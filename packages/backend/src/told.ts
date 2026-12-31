// What the Coach told the Player about their play before, so that it can follow its advice up: its own words from the
// log of its calls, with what was counted in the games since. The counting is done here and never by the model, which
// is told only of the worst mistakes of each game and took a mistake it wasn't told of for one that didn't happen.
import { moveLabel } from '@chess-coach/shared/chess';
import { clip } from '@chess-coach/shared/coach/brief';
import { ANOTHER, type WeAsked } from '@chess-coach/shared/coach/types';
import type { PlayTopic } from '@chess-coach/shared/traits';
import type { Talk } from '@chess-coach/shared/protocol';
import { all, transaction, type Db } from './db.ts';
import { ABOUT_THEIR_PLAY } from './coach/service.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf } from './lately.ts';
import { ownRows } from './player-picture.ts';
import { quickLooks } from './quick-look.ts';
import { taughtTalks, unteach } from './pupil.ts';
import { getSettings } from './settings.ts';
import { Since, type Count } from './since.ts';

/** How many earlier answers the Coach is reminded of, with what was counted since. */
const TOLD = 3;
/** And of the positions it went on to ask about, so that another evening brings others. */
const NEXT = 6;
/** How many before those it hears of in short. Without them it said "I have no record of telling you that", of an answer two days old. */
const OLDER = 10;

/** What the Coach may have told them to work on, as far as it can be counted game by game. */
const COUNTED: readonly [PlayTopic, string][] = [
  ['taken', 'left something to be taken'],
  ['opening-moves', 'went wrong in the first ten moves'],
  ['free', 'missed a free piece'],
  ['mates', 'missed a mate in one or two'],
];
/** "3 (before: 40 in 100 games, clearly fewer)". */
const held = ({ wrong, before, clearly }: Count): string => (before === null ? String(wrong) : `${wrong} (before: ${before} in 100 games${clearly ? `, clearly ${clearly}` : ''})`);

function sinceSays(since: Since): string {
  if (!since.games) return 'They have played no game since.';
  const counts = since.looked ? COUNTED.map(([topic, says]) => `${says} in ${held(since.count(topic))}`) : [];
  const early = since.count('resigning');
  if (early.of) counts.push(`resigned when it wasn't lost yet in ${held(early)}`);
  const leftOut = since.withoutBullet ? ', bullet left out' : '';
  return `Games since: ${since.games}${since.controls ? ` (${since.controls})` : ''}. They lost on time in ${held(since.count('time'))}${leftOut}.${counts.length ? ` In the ${since.looked} looked through${leftOut}, they ${counts.join(', ')}.` : ''}`;
}

/** Earlier answers the Coach hears of when the app asks again. */
const ANSWERS = 2;

/** What the Player answered when the app asked how they had looked, newest first. */
const answered = (db: Db) => all<{ id: number; at: string; fen: string; san: string; question: string }>(db, `SELECT id, at, brief ->> '$.fen' AS fen, brief ->> '$.move.san' AS san, brief ->> '$.question' AS question
    FROM coach_calls WHERE job = 'why' AND brief ->> '$.weAsked' IS NOT NULL AND raw_reply IS NOT NULL ORDER BY id DESC`);

/** What the app asks now, with what the Player answered when it asked before: "on Monday, about 14. fxe6: I looked for checks". */
export function weAsked({ db, clock }: AppContext, asked: string): WeAsked {
  const before = answered(db).slice(0, ANSWERS);
  return { asked: clip(asked, 200), before: before.map(({ at, fen, san, question }) => `${dayOf(at, clock.now())}, about ${moveLabel(fen, san)}: “${clip(question, 150)}”`) };
}

interface Told { id: number; at: string; question: string; text: string; /** The move they asked it about, where there was one: “14. fxe6”. */ about?: string; /** What it said to each “Another one” after it. */ next: Omit<Told, 'next'>[] }

/** The questions about their play that the Coach answered, newest first. */
function talked(db: Db): Told[] {
  const talks: Told[] = [];
  let next: Told['next'] = [];
  for (const talk of answers(db)) {
    if (talk.question === ANOTHER) next.unshift(talk);
    // Asked in a Review meanwhile: it isn't what they went on from.
    else if (talk.about) talks.push({ ...talk, next: [] });
    else {
      talks.push({ ...talk, next });
      next = [];
    }
  }
  // What they went on from is forgotten or gone.
  const [first, ...rest] = next;
  if (first) talks.push({ ...first, next: rest });
  return talks;
}
const answers = (db: Db) => all<Omit<Told, 'next' | 'about'> & { fen: string; san: string | null }>(db, `SELECT id, at, brief ->> '$.question' AS question, raw_reply ->> '$.text' AS text, brief ->> '$.fen' AS fen, brief ->> '$.move.san' AS san
    FROM coach_calls WHERE ${ABOUT_THEIR_PLAY} AND raw_reply IS NOT NULL ORDER BY id DESC`)
  .flatMap(({ fen, san, ...talk }) => (talk.text ? [{ ...talk, ...(san ? { about: moveLabel(fen, san) } : {}) }] : []));

/** What the Coach told them, newest first. `except`: its answers in this conversation, which it hears of anyway. */
export function toldLines(app: AppContext, except: readonly string[]): string[] {
  const mine = ownRows(app.db);
  const looks = quickLooks(app);
  let games: number | undefined;
  return toldOf(app, except).slice(0, TOLD).map((t) => {
    const since = new Since(t.at, mine, looks);
    // Three answers of one evening came with the same six counts three times.
    const counted = since.games && since.games === games ? 'The same games since.' : sinceSays(since);
    games = since.games;
    return `${said(app, t, 120, 400)} ${wentOn(t)}${counted}`;
  });
}

/** What it told them before that, in short: for a question about their play, which may be about any of it. */
export const olderLines = (app: AppContext, except: readonly string[]): string[] =>
  toldOf(app, except).slice(TOLD, TOLD + OLDER).map((t) => `In short: ${said(app, t, 100, 160)}`);

/**
 * Without the talks from while it was told something about the Player that they have taken back since: asked what to work on, it went on
 * blaming the clock on a train that was no longer true.
 */
function toldOf({ db }: AppContext, except: readonly string[]): Told[] {
  const { corrections } = getSettings(db);
  const relied = new Set(all<{ id: number; line: string }>(db, "SELECT c.id, line.value AS line FROM coach_calls c, json_each(c.brief, '$.corrections') line")
    .filter(({ line }) => !corrections.includes(line)).map(({ id }) => id));
  return talked(db).filter(({ id, text }) => !relied.has(id) && !except.includes(text)).map((t) => ({ ...t, next: t.next.filter((n) => !relied.has(n.id)) }));
}
const said = ({ clock }: AppContext, { at, question, text, about }: Told, asked: number, answered: number) =>
  `${dayOf(at, clock.now())}, they asked${about ? ` about ${about}` : ''}: “${clip(question, asked)}” You said: “${clip(text, answered)}”`;

const wentOn = ({ next }: Told) => (next.length ? `Then, each time they asked for another one: ${next.slice(-NEXT).map((n) => `“${clip(n.text, 120)}”`).join(' ')} ` : '');

/** All that the Coach may be reminded of, for the Player to see and take out: every row that `toldLines`, `olderLines`, `weAsked` and `pupilLines` read. */
export function remembered(db: Db): Talk[] {
  return [
    ...talked(db).map(({ id, at, question, text, about }) => ({ id, at, said: question, answer: text, ...(about ? { about } : {}) })),
    ...answered(db).map(({ id, at, fen, san, question }) => ({ id, at, said: question, about: moveLabel(fen, san) })),
    ...taughtTalks(db),
  ].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
}

/**
 * Forgets what they talked about. The call stays in the log without its words, as calls are counted. Later calls were
 * reminded of it, so what each was told of earlier talks goes from the log too.
 */
export function forget({ db, coach }: Pick<AppContext, 'db' | 'coach'>, id: number | 'all'): void {
  const chosen = remembered(db).filter((t) => id === 'all' || t.id === id);
  const gone = [...chosen, ...talked(db).filter((t) => chosen.some((c) => c.id === t.id)).flatMap((t) => t.next.map((n) => ({ ...n, said: n.question })))];
  transaction(db, () => {
    unteach(db, chosen.map((t) => t.id));
    const blank = db.prepare("UPDATE coach_calls SET brief = '{}', raw_reply = NULL, stripped = '[]' WHERE id = ?");
    const looks = db.prepare('DELETE FROM coach_questions WHERE call_id = ?');
    for (const t of gone) {
      blank.run(t.id);
      looks.run(t.id);
    }
    if (gone.length) db.exec("UPDATE coach_calls SET brief = json_remove(brief, '$.told', '$.summary', '$.weAsked.before')");
  });
  coach.forget(gone.map((t) => t.said));
}
