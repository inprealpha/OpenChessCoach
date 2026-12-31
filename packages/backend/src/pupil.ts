// The pupil the Player teaches (shared/pupil.ts). The Coach only turns their words into conditions on a table of moves
// (pupil-moves.ts). What the pupil plays is counted here, and the Engine says what is wrong with it.
import { GRADE_THRESHOLDS, isBadGrade, standing, winningChances } from '@chess-coach/shared/grader';
import { PUT_RIGHT, type Pupil, type PupilPlace, type PupilScore } from '@chess-coach/shared/pupil';
import { playUci } from '@chess-coach/shared/chess';
import { PUPIL_COLUMNS, PupilTurns, type PupilMove, type PupilPosition, type PupilRule } from './pupil-moves.ts';
import { PUPIL_SCHEMA, PUPILS_TEACHER, pupilPrompt, type WentWrong } from './coach/prompts.ts';
import { getMeta, setMeta } from './db.ts';
import { AppError } from './errors.ts';
import type { Talk } from '@chess-coach/shared/protocol';
import type { AppContext } from './handlers/index.ts';
import { otherwiseIn, ownTurns } from './pupil-own.ts';
import { dayOf } from './lately.ts';

const KEY = 'pupil-rule';
const TAUGHT = 'pupil-taught';
/** `seen`: positions they were shown already. `wrongAt`: the one that `pupil.wrong` is about. */
interface Kept { pupil: Pupil; rules: PupilRule[]; seen: string[]; wrongAt?: PupilPosition }
/** What they taught it, for the Coach: the newest last. */
interface Taught { n: number; at: string; said: string[]; first: PupilScore; score: PupilScore }
const TAUGHT_KEPT = 4;
const LONGEST = 300;
const NOT_UNDERSTOOD = 'Your pupil didn’t get that. Say it in other words.';

/** This much of the winning chances, in hundredths, and a turn counts as saved or spoilt. */
const MATTERS = 15;
/** As good as the better move, in the Engine's measure. */
const AS_GOOD = GRADE_THRESHOLDS.Mistake / 2;
/** So many turns the Engine looks at for one that is plain to see. */
const LOOKED_AT = 8;

const keptIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, KEY) ?? 'null') as Kept | null;
const taughtIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, TAUGHT) ?? '[]') as Taught[];

/** The thousand turns are read once, when somebody first opens the pupil: it takes seconds. */
const read = new WeakMap<readonly PupilPosition[], Promise<PupilTurns>>();
function turnsOf({ pupilPositions }: AppContext): Promise<PupilTurns> {
  const turns = read.get(pupilPositions) ?? PupilTurns.read(pupilPositions);
  read.set(pupilPositions, turns);
  return turns;
}

export function pupilNow(app: AppContext): Pupil | null {
  void turnsOf(app).then(() => ownTurns(app));
  return keptIn(app)?.pupil ?? null;
}

interface Form { list: PupilRule[]; understood: string; missing: string }

/** The rules in the Player's words. Where the Coach wrote a condition that can't be read, it is told so once. */
async function rulesFor(app: AppContext, turns: PupilTurns, said: readonly string[], wrong: WentWrong | undefined, signal: AbortSignal): Promise<Form> {
  const prompt = pupilPrompt(PUPIL_COLUMNS, said, wrong);
  const ask = async (more = '') => (await app.coach.fillIn({ system: PUPILS_TEACHER, prompt: prompt + more, schema: PUPIL_SCHEMA }, signal)) as Form;
  let form = await ask();
  const fault = turns.faultIn(form.list);
  if (fault) form = await ask(`\n\nYour last list didn't work: ${fault}`);
  if (fault && turns.faultIn(form.list)) throw new AppError('coach-error', NOT_UNDERSTOOD);
  return form;
}

/** `before`: what the pupil was told already, as this device shows it. None: it starts afresh. */
export async function tellPupil(app: AppContext, text: string, before: readonly string[], signal: AbortSignal): Promise<Pupil> {
  const words = text.trim();
  if (!words || words.length > LONGEST) throw new AppError('bad-request', `Say it in at most ${LONGEST} characters.`);
  const kept = before.length ? keptIn(app) : null;
  const inOrder = () => JSON.stringify(before) === JSON.stringify(keptIn(app)?.pupil.said);
  const MEANWHILE = 'Your pupil was taught something else meanwhile. Here is where it stands.';
  if (before.length && !inOrder()) throw new AppError('bad-request', MEANWHILE);
  if (kept && !kept.pupil.wrong) throw new AppError('bad-request', 'Your pupil has learnt this. Try another rule.');
  const turns = await turnsOf(app);
  const said = [...(kept?.pupil.said ?? []), words];
  const wrong = kept?.pupil.wrong;
  /** The turn that went wrong, by itself. */
  const at = kept?.wrongAt && (await PupilTurns.read([kept.wrongAt]));
  const went = kept && wrong && at ? {
    fen: wrong.fen, rules: kept.rules, played: wrong.bad.move.san, better: wrong.good.san,
    rows: at.turns[0]!.moves.filter((m) => m.uci === wrong.bad.move.uci || m.uci === wrong.good.uci).map((m) => ({ uci: m.uci, ...m.row })),
  } : undefined;
  let form = await rulesFor(app, turns, said, went, signal);
  const stillThere = (rules: readonly PupilRule[]) => at?.playedBy(rules)[0]!.uci === wrong?.bad.move.uci;
  if (went && !form.missing && stillThere(form.list)) form = await rulesFor(app, turns, [...said.slice(0, -1), `${words} (you still play the same move there)`], { ...went, rules: form.list }, signal);

  const plays = turns.playedBy(form.list);
  // It has nothing new to go by: "why?" used to cost them a correction, and "trust your instincts" counted as learnt.
  const did = turns.playedBy(kept?.rules ?? []);
  if ((form.missing || !form.list.length) && plays.every((m, i) => m === did[i])) throw new AppError('bad-request', form.missing || NOT_UNDERSTOOD);
  const changed = plays.map((now, i) => ({ i, now, own: turns.turns[i]!.plays })).map((c) => ({ ...c, by: c.now.loss - c.own.loss }));
  const [better, worse] = [changed.filter((c) => c.by <= -MATTERS), changed.filter((c) => c.by >= MATTERS)];
  const score = { saved: better.length, caused: worse.length };
  const seen = kept?.seen ?? [];
  const last = said.length > PUT_RIGHT;
  const turned = (of: typeof changed, better: 'now' | 'own'): Turned[] => of.map(({ i, now, own }) => ({ position: app.pupilPositions[i]!, fen: turns.turns[i]!.fen, ...(better === 'now' ? { bad: own, good: now } : { bad: now, good: own }) }));
  const [helped, goesWrong] = await Promise.all([
    kept ? undefined : plainest(app, turned(better, 'now'), seen, signal),
    last ? undefined : (async () => (await inTheirGames(app, form.list, seen, signal)) ?? plainest(app, turned(worse, 'own'), seen, signal))(),
  ]);
  signal.throwIfAborted();
  if (kept && !inOrder()) throw new AppError('bad-request', MEANWHILE);
  const again = at && wrong ? await againAt(app, wrong, at.playedBy(form.list)[0]!.uci, signal) : undefined;
  const pupil: Pupil = {
    said, understood: form.understood, score, first: kept?.pupil.first ?? score,
    // Beside a right move it made simulated players doubt whether the pupil had understood them or just copied the move.
    ...(form.missing && again?.went !== 'well' ? { missing: form.missing } : {}),
    ...(again ? { again } : {}), ...(helped ? { helped: helped.place } : {}), ...(goesWrong ? { wrong: goesWrong.place } : {}),
  };
  const now: Kept = { pupil, rules: form.list, seen: [...seen, ...[helped, goesWrong].flatMap((p) => p?.place.fen ?? [])], ...(goesWrong ? { wrongAt: goesWrong.position } : {}) };
  setMeta(app.db, KEY, JSON.stringify(now));
  const earlier = kept ? taughtIn(app).slice(0, -1) : taughtIn(app);
  setMeta(app.db, TAUGHT, JSON.stringify([...earlier, { n: (earlier.at(-1)?.n ?? 0) + 1, at: app.clock.now().toISOString(), said, first: pupil.first, score }].slice(-TAUGHT_KEPT)));
  return pupil;
}

async function againAt(app: AppContext, place: PupilPlace, now: string, signal: AbortSignal): Promise<NonNullable<Pupil['again']>> {
  const again = (went: 'well' | 'same' | 'wrong') => ({ place, uci: now, san: playUci(place.fen, now)!.san, went });
  if (now === place.bad.move.uci) return again('same');
  const [plays, better] = await Promise.all([now, place.good.uci].map((uci) => app.desktopEngine.grade(place.fen, uci, 1, signal)));
  return again(plays!.move.winLoss <= better!.move.winLoss + AS_GOOD ? 'well' : 'wrong');
}

interface Turned { position: PupilPosition; fen: string; bad: PupilMove; good: PupilMove }
interface Proven { position: PupilPosition; place: PupilPlace }

/** What goes wrong there, where the Engine agrees at its usual depth. */
async function placeAt(app: AppContext, fen: string, bad: string, good: string, signal: AbortSignal): Promise<PupilPlace | undefined> {
  const [wrong, right] = await Promise.all([bad, good].map((uci) => app.desktopEngine.grade(fen, uci, 1, signal)));
  if (!wrong || !right || !isBadGrade(wrong.move.grade) || wrong.move.winLoss - right.move.winLoss < GRADE_THRESHOLDS.Mistake) return undefined;
  if (standing(winningChances(right.move.playedScore)) === 'losing') return undefined;
  return { fen, bad: { move: wrong.move, replies: wrong.replies[0]?.pv ?? [] }, good: { uci: right.move.uci, san: right.move.san } };
}

/** The turn where it is plainest what goes wrong: a piece left to be taken comes first, then what costs most. */
async function plainest(app: AppContext, of: readonly Turned[], seen: readonly string[], signal: AbortSignal): Promise<Proven | undefined> {
  const hangs = (m: PupilMove) => (Number(m.row.leaves) >= 3 ? 1 : 0);
  const inOrder = of.filter(({ fen }) => !seen.includes(fen)).sort((a, b) => hangs(b.bad) - hangs(a.bad) || Math.min(50, b.bad.loss - b.good.loss) - Math.min(50, a.bad.loss - a.good.loss));
  for (const { position, fen, bad, good } of inOrder.slice(0, LOOKED_AT)) {
    const place = await placeAt(app, fen, bad.uci, good.uci, signal);
    if (place) return { position, place };
  }
  return undefined;
}

/** A turn of the Player's own that they played well, and by their rule would not have. */
async function inTheirGames(app: AppContext, rules: readonly PupilRule[], seen: readonly string[], signal: AbortSignal): Promise<Proven | undefined> {
  let looked = 0;
  for await (const { position, fen, game, bad } of otherwiseIn(app, rules, signal)) {
    if (seen.includes(fen)) continue;
    const place = await placeAt(app, fen, bad, position.plays, signal);
    if (place) return { position, place: { ...place, game } };
    if (++looked === LOOKED_AT) return undefined;
  }
  return undefined;
}

/** What they taught it, among what the Coach remembers. A Coach call's id is above 0, so these are below. */
export const taughtTalks = (db: AppContext['db']): Talk[] =>
  taughtIn({ db }).map(({ n, at, said }) => ({ id: -n, at, said: said.join(' · '), about: 'your pupil' }));

/** Forgets some of it, and the pupil itself where it was taught that. */
export function unteach(db: AppContext['db'], ids: readonly number[]): void {
  const taught = taughtIn({ db });
  const gone = taught.filter(({ n }) => ids.includes(-n)).map(({ said }) => JSON.stringify(said));
  if (!gone.length) return;
  setMeta(db, TAUGHT, JSON.stringify(taught.filter(({ n }) => !ids.includes(-n))));
  if (gone.includes(JSON.stringify(keptIn({ db })?.pupil.said))) setMeta(db, KEY, 'null');
}

/** What they had it try, in their own words, for the Coach. */
export function pupilLines(app: AppContext): string[] {
  return taughtIn(app).reverse().map(({ at, said: [rule, ...then], first, score }) =>
    `${dayOf(at, app.clock.now())}, they tried a rule on a beginner in the app, to see where it goes wrong: ${JSON.stringify(rule)}. They may not go by it themselves. Kept to the letter in 1000 positions it saved the beginner ${first.saved} mistakes and led to ${first.caused}.${then.length ? ` Where it went wrong they added: ${then.map((t) => JSON.stringify(t)).join(', ')}. After that it was ${score.saved} and ${score.caused}.` : ''}`);
}
