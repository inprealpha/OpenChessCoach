// The one piece of work the Player agreed to (shared/work.ts): kept here, with what their games since show.
import type { Start } from '@chess-coach/shared/coach/types';
import { INITIAL_FEN, legalMoves, moveLabel, playLine, playUci } from '@chess-coach/shared/chess';
import { VALUE } from '@chess-coach/shared/coach/explain';
import { goneSince, named } from '@chess-coach/shared/material-down';
import { workOn } from '@chess-coach/shared/player-picture';
import { ABOUT, type PlayTopic, type Turn } from '@chess-coach/shared/traits';
import { PRACTISE, TOOK_NOTHING, UNCOUNTED, wentSays, WORK, type DayAtWork, type LeftPiece, type LostPiece, type LostPieces, type WorkIn, type WorkSoFar } from '@chess-coach/shared/work';
import { all, getMeta, one, setMeta } from './db.ts';
import { practiceDay, tookAsMuch } from '@chess-coach/shared/second-chance';
import { GRADE_THRESHOLDS, isBadGrade, standing, type MoveGrade } from '@chess-coach/shared/grader';
import { AppError } from './errors.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf, drawnBy } from './lately.ts';
import { speedOf } from './game-record.ts';
import { againstApp, clocksIn, ownRow, ownRows, pictureOf, scoreOf, type OwnGame } from './player-picture.ts';
import { onlyTakenBack } from './games.ts';
import { hasOf, quickLooks, type QuickLook } from './quick-look.ts';
import { ENOUGH_BEFORE, ENOUGH_TO_SAY, sinceThen, WENT_WRONG, wentWrongIn, type Game, type Since } from './since.ts';
import { leftBehind } from './turns.ts';

const KEY = 'work';
export interface Kept { topic: PlayTopic; at: string }

/** How a game went, after "3 games since:": where it went wrong, and where it never did. */
const WENT: Record<PlayTopic, { wrong: string; right: string }> = {
  taken: { wrong: 'left something', right: 'left nothing to be taken' },
  'opening-moves': { wrong: 'went wrong', right: 'never went wrong there' },
  free: { wrong: 'missed something', right: 'missed nothing' },
  mates: { wrong: 'missed one', right: 'missed none' },
  time: { wrong: 'lost on time', right: 'never lost on time' },
  resigning: { wrong: 'gave up early', right: 'never gave up early' },
  'won-games': { wrong: 'let one slip', right: 'let none slip' },
};

/** The piece of work that such a start is practice for. */
export const workBehind = (start: Start): PlayTopic | undefined =>
  (Object.keys(PRACTISE) as PlayTopic[]).find((topic) => JSON.stringify(PRACTISE[topic]) === JSON.stringify(start));

/** What the app would have them work on, where their mistake in this second chance is one of that kind. Nothing once they agreed to something: they aren't asked again. */
export function workAt(app: AppContext, position: string): PlayTopic | null {
  if (keptIn(app)) return null;
  const topic = workOn(pictureOf(app))?.trait?.topic;
  const kind = topic && WENT_WRONG[topic];
  const chance = one<{ game_id: number; ply: number }>(app.db, 'SELECT game_id, ply FROM second_chances WHERE position = ? ORDER BY game_id DESC', position);
  const look = chance && quickLooks(app).get(chance.game_id);
  return kind && look && hasOf(kind, { ...look, seen: look.seen.filter((s) => s.ply === chance.ply) }) ? topic : null;
}

/** How many of the newest games are gone through for pieces lost the same way, and how many of them are named. */
const NEWEST = 20;
const NAMED = 3;
/** Moves of the game itself: more make a list. */
const HERE = 2;

/**
 * What the Review of a game says of the piece of work: while they haven't agreed to one, that this game wasn't the only one
 * where it went wrong; afterwards, how it went in this game. In three simulated first evenings of three this is the page they
 * went to by themselves, and nobody opened How you play from the menu.
 */
export function workIn(app: AppContext, gameId: number): WorkIn | null {
  const row = ownRow(app.db, gameId);
  if (row?.source === 'engine') return workAgainstApp(app, row);
  const [rows, looks] = [ownRows(app.db), quickLooks(app)];
  const trait = rows.some((g) => g.id === gameId) && workOn(pictureOf(app))?.trait;
  if (!row || !trait) return null;
  const { topic, costs, because } = trait;
  const look = looks.get(gameId);
  const kept = keptIn(app);
  const since = !!kept && Date.parse(row.played_at) > Date.parse(kept.at);
  const how = wentHow(topic, row, look);
  // Of the clock and of resigning, the result has said already that it went well.
  if (!how || (!how.wrong && !(since && WENT_WRONG[topic]))) return null;
  // After a loss nobody believes it: one had lost a knight to a fork that no single move gave away.
  if (!how.wrong && scoreOf(row) === 0) return null;
  return {
    topic,
    ...(since ? { went: WENT[topic][how.wrong ? 'wrong' : 'right'] } : {}),
    moves: how.moves,
    before: since || topic !== 'taken' ? null : lostLately(rows.flatMap((g) => (looks.has(g.id) ? [{ row: g, turns: looks.get(g.id)!.seen }] : [])), gameId)?.biggest[0] ?? null,
    costs: costs ?? because[0]!,
  };
}

/** Whether it went wrong in a game, and at which moves; undefined where the game can't say. */
function wentHow(topic: PlayTopic, row: OwnGame, look: QuickLook | undefined): { wrong: boolean; moves: WorkIn['moves'] } | undefined {
  const [went, kind] = [wentWrongIn(topic, row, look), WENT_WRONG[topic]];
  if (went === undefined) return undefined;
  const left = topic === 'taken' && look ? leftIn(row, look.seen) : [];
  const plies = kind && look ? look.seen.filter((s) => hasOf(kind, { ...look, seen: [s] }) && !(topic === 'taken' && !left.some((l) => l.ply === s.ply) && isTrade(row, s))).map((s) => s.ply) : [];
  // A piece lost at once comes before one that nobody took: the first two of the game were named, and the knight and the bishop it lost weren't.
  const weight = (l: ReturnType<typeof leftIn>[number] | undefined) => (l ? VALUE[l.role] + (l.lost ? VALUE.queen : 0) : 0);
  const worst = plies.map((ply) => ({ ply, here: left.find((l) => l.ply === ply) })).sort((a, b) => weight(b.here) - weight(a.here)).slice(0, HERE).sort((a, b) => a.ply - b.ply);
  return { wrong: went && (topic !== 'taken' || plies.length > 0), moves: worst.map(({ ply, here }) => here ?? { ply, move: played(row, ply).label }) };
}

/** How a game against the app went for what they work on, played since they agreed. It is said and never counted: a move that the app let them take back went wrong all the same. */
function workAgainstApp(app: AppContext, row: OwnGame): WorkIn | null {
  const [kept, look] = [keptIn(app), quickLooks(app).get(row.id)];
  if (!kept || !look || Date.parse(row.played_at) <= Date.parse(kept.at)) return null;
  const { topic } = kept;
  // Played on from a position, it has no first ten moves; and without a clock nobody's time runs out.
  const how = (topic === 'time' && !clocksIn(row).control) || topic === 'resigning' || (topic === 'opening-moves' && row.start_fen !== INITIAL_FEN) ? undefined : wentHow(topic, row, look);
  const back = takenBackAt(app, topic, row);
  const wrong = how?.wrong || back.length > 0;
  const onTime = drawnBy(row) === 'time running out' ? 'ran out of time' : 'didn’t lose on time';
  return {
    topic,
    ...(!how ? {} : { went: wrong ? WENT[topic].wrong : topic === 'time' ? onTime : scoreOf(row) ? WENT[topic].right : 'lost to something else' }),
    moves: how ? [...how.moves, ...back].slice(0, HERE).sort((a, b) => a.ply - b.ply) : [],
    uncounted: true, before: null, costs: '',
  };
}

/** The moves they took back that went wrong in this way. */
function takenBackAt({ db }: AppContext, topic: PlayTopic, row: OwnGame): WorkIn['moves'] {
  if (topic !== 'taken' && topic !== 'opening-moves') return [];
  const line = playLine(row.start_fen, row.moves.split(' '));
  // Whoever took a move back and then resigned, or ran out of time, played nothing in its place.
  const positions = [...line.map((m) => m.fenBefore), line.at(-1)?.fenAfter ?? row.start_fen];
  return onlyTakenBack(db, row).flatMap(({ position, uci }) => {
    const [at, move] = [positions.indexOf(position), playUci(position, uci)];
    if (at < 0 || !move) return [];
    const back = { ply: at + 1, move: moveLabel(position, move.san), takenBack: true as const };
    if (topic === 'opening-moves') return ABOUT[topic]({ ply: back.ply }) ? [back] : [];
    const role = leftBehind({ ...move, side: row.player_side })?.piece;
    const mated = legalMoves(move.fenAfter).some((reply) => playUci(move.fenAfter, reply)!.san.endsWith('#'));
    return role && role.role !== 'pawn' && !mated && !tookAsMuch(move, role.square, line[at - 1]) ? [{ ...back, role: role.role }] : [];
  });
}

/** Of the games against the app since they agreed: that they aren't counted, and how the last one went. */
function appGamesSay(app: AppContext, { topic, at }: Kept): string {
  const [last] = againstApp(app.db, at);
  if (!last) return '';
  const went = wentSays(workAgainstApp(app, last) ?? { topic, moves: [] }).map((p) => p.text).join('');
  return ` ${UNCOUNTED}${went ? ` In your last game against it ${went}` : ''}`;
}

/**
 * `games`: those looked through, the newest first. `except`: the game that it stands beside. Not what went in a game that was
 * lost already: of 51 pieces named to 20 Players 9 had, a queen given up twelve pawns down among them.
 */
export function lostLately(games: readonly { row: OwnGame; turns: readonly (LeftTurn & Pick<Turn, 'before'>)[] }[], except?: number): LostPieces | null {
  const newest = games.slice(0, NEWEST);
  const lost = newest.filter(({ row }) => row.id !== except).map(({ row, turns }) => lostIn(row, turns.filter(inPlay)));
  // One of each game: twice against the same person reads like one story.
  const biggest = dearest(lost.flatMap((of) => dearest(of).slice(0, 1))).slice(0, NAMED).map(({ role: _role, ...l }) => l);
  return biggest.length ? { of: newest.length, times: lost.flat().length, biggest } : null;
}

type LeftTurn = Pick<Turn, 'ply' | 'left' | 'reply'>;

const opponentIn = (row: OwnGame) => (row.player_side === 'white' ? row.black : row.white);
const inPlay = (t: Pick<Turn, 'before'>) => standing(t.before) !== 'losing';
const dearest = <T extends Pick<LeftPiece, 'role'>>(of: readonly T[]) => [...of].sort((a, b) => VALUE[b.role] - VALUE[a.role]);

const lostIn = (row: OwnGame, turns: readonly LeftTurn[]): (LostPiece & Pick<LeftPiece, 'role'>)[] =>
  leftIn(row, turns).flatMap(({ lost, ...l }) => (lost ? [{ ...l, lost, gameId: row.id, opponent: opponentIn(row) }] : []));

/**
 * Pieces they left while the game was open that the opponent could have had and never took. Not where the opponent did
 * something as good instead: they missed nothing then, which only the Player's next turn tells.
 */
const missedIn = (row: OwnGame, turns: readonly Turn[]): (LeftPiece & { gameId: number; opponent: string })[] =>
  leftIn(row, turns.filter(inPlay)).flatMap(({ lost: _lost, stayed, ...l }) => {
    const [then, next] = [turns.find((t) => t.ply === l.ply)!, turns.find((t) => t.ply === l.ply + 2)];
    return stayed && next && next.before >= then.before - then.loss / 2 ? [{ ...l, gameId: row.id, opponent: opponentIn(row) }] : [];
  });

/** The newest so many games are what is usual: over 540 evenings of 20 real Players, only 13 lay outside of what luck does to it. */
const USUAL = 100;

/** Playing a hundred games through takes 0.2 s, and the menu asks again with every game that is looked through. */
const wentIn = new Map<string, boolean>();
function pieceWent(row: OwnGame, turns: readonly LeftTurn[]): boolean {
  const left = turns.filter((t) => t.left);
  if (!left.length) return false;
  const key = JSON.stringify([row.start_fen, row.moves, row.player_side, left.map((t) => [t.ply, t.reply])]);
  if (!wentIn.has(key)) wentIn.set(key, lostIn(row, left).length > 0);
  return wentIn.get(key)!;
}

/** In how many of these games a piece they left was taken. One not looked through yet can't say. */
function lostGames(games: readonly Game[]): { lost: number; of: number } {
  const looked = games.flatMap(({ row, look }) => (look ? [pieceWent(row, look.seen)] : []));
  return { lost: looked.filter(Boolean).length, of: looked.length };
}

const usualOf = (before: readonly Game[]) => lostGames(before.filter((g) => g.look).slice(0, USUAL));

/**
 * How often a piece goes, for beside what went in one evening or since they began. Without it every reader asked "is that
 * better than usual?". Never the last evenings side by side: with nothing changed, 38 in 100 rows of five look like a trend.
 */
function usually(before: readonly Game[], when: string): string | undefined {
  const { lost, of } = usualOf(before);
  return of < ENOUGH_BEFORE ? undefined : `In your ${of} games before ${when}, you lost such a piece in ${lost || 'none'}.`;
}

/** The games of the last day they played, all looked through, those before them, and "today’s 4 games". */
interface Evening { games: readonly Game[]; before: readonly Game[]; day: string; name: string }

/**
 * How the last day they played went, for whoever works on what can be taken: the other pieces of work come up too seldom to
 * say something of an evening. All of the day's games, those before they agreed too: after six games it said "in today’s game".
 */
function dayAtWork(app: AppContext, { topic, at }: Kept): Pick<WorkSoFar, 'day' | 'bullet'> {
  if (topic !== 'taken') return {};
  const now = app.clock.now().getTime();
  const time = (g: OwnGame) => Date.parse(g.played_at);
  const played = ownRows(app.db);
  const own = played.filter((g) => speedOf(g) !== 'bullet');
  // Whoever plays bullet too would miss those games, and whoever plays nothing else would wait for this for good.
  const bulletSince = (from: number) => played.some((g) => speedOf(g) === 'bullet' && time(g) > from);
  const last = own[0] && time(own[0]) > Date.parse(at) ? practiceDay(time(own[0])) : 0;
  if (last <= practiceDay(now, -DAYS_BACK)) return bulletSince(Date.parse(at)) ? { bullet: true } : {};
  const count = own.filter((g) => practiceDay(time(g)) === last).length;
  const day = last === practiceDay(now) ? 'today' : last === practiceDay(now, -1) ? 'yesterday' : new Date(last).toLocaleDateString('en-GB', { weekday: 'long' });
  const name = `${day}’s ${count === 1 ? '' : `${count} `}${bulletSince(last) ? 'non-bullet ' : ''}${count === 1 ? 'game' : 'games'}`;
  const looks = quickLooks(app);
  const all = own.map((row) => ({ row, look: looks.get(row.id) }));
  const evening = { games: all.slice(0, count), before: all.slice(count), day, name };
  return { day: evening.games.every((g) => g.look) ? piecesLeft(evening) : { says: `Looking through ${name}…` } };
}

/** Each piece that went counts, or "they took none" would be false; named is one that went while the game was still open, where there is one. */
function piecesLeft(evening: Evening): DayAtWork {
  const lost = evening.games.map(({ row, look }) => ({ all: lostIn(row, look!.seen), open: lostIn(row, look!.seen.filter(inPlay)) }));
  const [piece] = [...dearest(lost.flatMap((l) => l.open)), ...dearest(lost.flatMap((l) => l.all))];
  const times = lost.filter((l) => l.all.length).length;
  const usual = usually(evening.before, evening.day);
  const beside = usual ? { usual } : {};
  // Without the opponent, whom no reader missed: with one, four in ten evenings took a fourth line on a phone, which moved the rows below.
  if (piece) return { says: `In ${evening.games.length === 1 ? '' : `${times} of `}${evening.name} you lost a piece you left hanging${times === 1 ? ':' : ', among them'}`, at: { text: piece.lost, gameId: piece.gameId, ply: piece.ply, after: '.' }, ...beside };
  // Of "they took nothing you left hanging" all readers asked whether they had left something and were lucky, and after a loss
  // what it was then. What is usual counts the pieces that went, so it stands only beside a plain "nothing".
  const [missed] = dearest(evening.games.flatMap(({ row, look }) => missedIn(row, look!.seen)));
  if (missed) return { says: `In ${evening.name} you left ${A[missed.role]} hanging with`, at: { text: missed.move, gameId: missed.gameId, ply: missed.ply, after: ` against ${missed.opponent}, and they missed it.` } };
  // Not "you left none": on 4 of 24 such evenings a longer search found one.
  const says = `In ${evening.name} ${TOOK_NOTHING}.`;
  const [worst] = evening.games.filter(({ row }) => scoreOf(row) < 1)
    .flatMap(({ row, look }) => look!.seen.filter((s) => inPlay(s) && s.loss >= GRADE_THRESHOLDS.Blunder).map((s) => ({ ...s, row })))
    .sort((x, y) => y.loss - x.loss);
  if (!worst || leftIn(worst.row, [worst]).length) return { says, ...beside };
  const { row, ply } = worst;
  const came = cameOf(row, ply, evening.games.find((g) => g.row === row)!.look!.seen);
  // "They took nothing you left hanging" beside a piece that went: 4 of 4 readers asked which of the two is true.
  const start = came?.startsWith('you lost') ? `In ${evening.name} what cost you most was` : `${says} What cost you most was${came ? '' : ' something else:'}`;
  return { says: start, at: { text: played(row, ply).label, gameId: row.id, ply, after: ` against ${opponentIn(row)}${came ? `: ${came}` : ''}.` } };
}

/** A piece won by a fork is gone after as many half-moves, and mate in three is over. */
const CAME_BY = 8;

/**
 * What came of a mistake in the game: "you lost a rook for a pawn". Of "something else" all readers asked what. Only what
 * happened: of a chance that they gave or missed, readers asked how it can have cost them most. Undefined where that may
 * have come of their next mistake.
 */
function cameOf(row: OwnGame, ply: number, turns: readonly Pick<Turn, 'ply' | 'loss'>[]): string | undefined {
  const { move, next } = played(row, ply, CAME_BY);
  if (turns.some((t) => t.ply > ply && t.ply < ply + CAME_BY && t.loss >= GRADE_THRESHOLDS.Mistake)) return undefined;
  const end = next.at(-1);
  if (end?.san.endsWith('#')) return 'they mated you';
  // A new queen would count as one that the Player lost.
  if (!end || next.some((m) => m.san.includes('='))) return undefined;
  // After the Player's own move, or where the game ended with nothing to take back.
  const over = next.length < CAME_BY && !legalMoves(end.fenAfter).some((uci) => uci.slice(2, 4) === end.uci.slice(2, 4));
  const last = over ? end : next.findLast((_, i) => i % 2 === 1);
  const gone = last && goneSince(row.player_side, move.fenBefore, last.fenAfter);
  return gone && gone.by >= VALUE.knight - VALUE.pawn ? `you lost ${named(gone)}` : undefined;
}

const A: Record<LeftPiece['role'], string> = { pawn: 'a pawn', knight: 'a knight', bishop: 'a bishop', rook: 'a rook', queen: 'your queen', king: 'your king' };

function played(g: OwnGame, ply: number, until = UNTIL) {
  const line = playLine(g.start_fen, g.moves.split(' ').slice(0, ply + until));
  const move = line[ply - 1]!;
  return { move, last: line[ply - 2], next: line.slice(ply), label: moveLabel(move.fenBefore, move.san) };
}

/** Two more moves of their own: of 364 pieces taken at once, 59 had been won back by then, queen trades among them. */
const UNTIL = 4;

/** "33… Rxc1", after which the rook on c1 goes too: of 1,198 pieces that four players had "left", 205 were such a trade. */
function isTrade(g: OwnGame, { ply, reply }: LeftTurn): boolean {
  const { move, last } = played(g, ply);
  const piece = leftBehind({ ...move, side: g.player_side }, reply)?.piece;
  return !!piece && tookAsMuch(move, piece.square, last);
}

/** The pieces the Player left in a game, pawns and trades aside. `lost`: the opponent took it at once and it wasn't won back, with what they had for it: "a queen for a pawn". `stayed`: nobody took it in their next two moves, or anything else. */
function leftIn(g: OwnGame, turns: readonly LeftTurn[]): (LeftPiece & { lost?: string; stayed?: true })[] {
  const plies = g.moves.split(' ').length;
  return turns.filter((s) => s.left && s.ply <= plies).flatMap(({ ply, reply }) => {
    const { move, last, next, label } = played(g, ply);
    const piece = leftBehind({ ...move, side: g.player_side }, reply)?.piece;
    if (!piece || piece.role === 'pawn') return [];
    const own = next.filter((_, i) => i % 2 === 1);
    const [gone] = (own.length ? own : next.slice(0, 1)).map((m) => goneSince(g.player_side, move.fenBefore, m.fenAfter)).sort((a, b) => a.by - b.by);
    const lost = gone && next[0]!.uci.slice(2, 4) === piece.square && gone.by >= VALUE.knight - VALUE.pawn && gone.short[0] === piece.role;
    const stayed = gone && own.length && gone.by < VALUE.pawn && !next.some((m, i) => i % 2 === 0 && m.uci.slice(2, 4) === piece.square);
    if (!lost && tookAsMuch(move, piece.square, last)) return [];
    return [{ ply, move: label, role: piece.role, ...(lost ? { lost: named(gone) } : {}), ...(stayed ? { stayed } : {}) }];
  });
}

export function keepWork(app: AppContext, topic: PlayTopic | null): WorkSoFar | null {
  if (topic !== null && !Object.hasOwn(WORK, topic)) throw new AppError('bad-request', 'That is no piece of work.');
  setMeta(app.db, KEY, JSON.stringify(topic && { topic, at: app.clock.now().toISOString() }));
  return workSoFar(app);
}

/** What the Player agreed to work on. */
export const keptIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, KEY) ?? 'null') as Kept | null;

export function workSoFar(app: AppContext): WorkSoFar | null {
  const kept = keptIn(app);
  if (!kept) return null;
  const { topic, at } = kept;
  const since = sinceThen(app, at);
  const clearly = changeIn(topic, since);
  return { ...dayAtWork(app, kept), topic, since: `${sinceSays(topic, since)}${newOnesSay(app, topic)}${appGamesSay(app, kept)}`, ...(clearly ? { changed: CLEARLY[clearly] } : since.looked >= NO_CHANGE ? { stuck: true } : {}) };
}

/** How far back a mistake counts as one that came back. */
const DAYS_BACK = 7;

/**
 * How many times this week the first try at a position left something to be taken, for a Player who works on just that: once a
 * day, at the first of the day, and only where another day this week had one. Said at each of them, somebody who practises
 * every day would hear it up to 10 times a week. Never of a kind they didn't agree to: four counts said unasked were luck.
 */
export function leftAgain({ db }: Pick<AppContext, 'db'>, now: number): number | undefined {
  if (keptIn({ db })?.topic !== 'taken') return undefined;
  const week = all<{ at: string }>(db, 'SELECT at FROM chance_tries WHERE first = 1 AND left_taken = 1 AND at >= ? AND at <= ?', new Date(practiceDay(now, 1 - DAYS_BACK)).toISOString(), new Date(now).toISOString());
  const today = week.filter(({ at }) => Date.parse(at) >= practiceDay(now)).length;
  return today === 1 && week.length > 1 ? week.length : undefined;
}

/** How the positions that stand in went: how often the Player went wrong at the first try, and how often players of that level do. */
export function standInsTried({ db, newPositions }: Pick<AppContext, 'db' | 'newPositions'>): { tried: number; wrong: number; usual: number } {
  const first = all<{ position: string; grade: MoveGrade | null }>(db, 'SELECT s.position, t.grade, MIN(t.id) FROM stand_ins s JOIN chance_tries t ON t.position = s.position WHERE t.first = 1 GROUP BY s.position');
  return {
    tried: first.length,
    wrong: first.filter(({ grade }) => grade === null || isBadGrade(grade)).length,
    usual: first.reduce((sum, { position }) => sum + (newPositions.get(position)?.known.held?.danger ?? 0), 0),
  };
}

/** With fewer, one lucky move would be the news. */
const NEW_ONES = 5;

/** Whether what they found in their own positions holds in ones they had never seen, long before their games can show it. */
function newOnesSay(app: AppContext, topic: PlayTopic): string {
  if (topic !== 'taken') return '';
  const { tried, wrong, usual } = standInsTried(app);
  const often = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`;
  return tried < NEW_ONES ? '' : ` In ${tried} positions new to you, you went wrong ${often(wrong)}. Players at your level do about ${often(Math.round(usual))}.`;
}

/** For the Coach, which hears of it before its own advice. */
export function workLine(app: AppContext): string[] {
  const kept = keptIn(app);
  return kept ? [`${dayOf(kept.at, app.clock.now())}, they said they would work on this: “${WORK[kept.topic]}” ${sinceSays(kept.topic, sinceThen(app, kept.at))}${newOnesSay(app, kept.topic)}${appGamesSay(app, kept)}`] : [];
}

/** After so many games without a clear change, keeping it in mind hasn't been enough. */
const NO_CHANGE = 20;
const CLEARLY = { fewer: 'Clearly less often than before.', more: 'Clearly more often than before.' };
/** Pieces left are counted by the time, as somebody leaves one in most games whatever they do; the rest by the game. */
const changeIn = (topic: PlayTopic, since: Since) => (since.pending && topic !== 'time' ? null : topic === 'taken' ? leftAndLost(since) : since.count(topic).clearly);

/** Not where the pieces that went say the opposite: it stood beside "in 25 of 66 games", after "in 21 of 63" before, that they leave something clearly less often. */
function leftAndLost(since: Since): 'fewer' | 'more' | null {
  const clearly = since.left();
  if (!clearly) return null;
  const [now, then] = [lostGames(since.now), usualOf(since.then)];
  const more = now.lost * then.of - then.lost * now.of;
  return (clearly === 'fewer' ? more > 0 : more < 0) ? null : clearly;
}

function sinceSays(topic: PlayTopic, since: Since): string {
  if (!since.games) return 'Your next game against another person counts.';
  const games = `${since.games} ${since.games === 1 ? 'game' : 'games'} since`;
  // What the menu counts of an evening. Pieces left were counted here, and lost ones there: the two pages didn't agree.
  const lost = topic === 'taken' ? lostGames(since.now) : undefined;
  const { wrong, of, before } = lost ? { wrong: lost.lost, of: lost.of, before: null } : since.count(topic);
  // Only the clock is known without the Engine.
  if (topic !== 'time' && since.pending) return `${games}, still being looked through.`;
  if (!of) return topic === 'won-games' && since.looked ? `${games}, none that you were winning.` : `${games}, not looked through yet.`;
  const some = topic === 'won-games' ? 'where you were winning' : since.withoutBullet ? 'counted (bullet isn’t)' : 'looked through';
  const counted = `${games}${of < since.games ? `, ${of} ${some}` : ''}`;
  const clearly = changeIn(topic, since);
  const change = clearly || of >= ENOUGH_TO_SAY ? ` ${clearly ? CLEARLY[clearly] : 'No clear change yet.'}` : '';
  if (lost) {
    const usual = usually(since.then, 'you began');
    // Whether it changed is told by all that they left: that shows sooner than by what was taken.
    return `${counted}: ${wrong ? `you lost a piece you left hanging${of > 1 ? ` in ${wrong}` : ''}` : TOOK_NOTHING}.${usual ? ` ${usual}` : ''}${clearly ? ` You leave something ${CLEARLY[clearly].toLowerCase()}` : usual ? change : ''}`;
  }
  const went = WENT[topic];
  return `${counted}: ${wrong ? `${went.wrong}${of > 1 ? ` in ${wrong}` : ''}` : went.right}.${before === null ? '' : ` Before that, in ${before} of 100 games.${change}`}`;
}
