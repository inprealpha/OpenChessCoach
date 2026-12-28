// The Player's own moves as the Coach can look through them: any idea about how to play, such as "don't bring the
// queen out early", as a condition on a table of their moves. The model writes the condition; the counting stays
// here, and the Engine says what happened in the examples.
import { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import { attacks, makeSquare, parseSquare, parseUci } from 'chessops';
import { moveLabel, moveNumberOf, otherSide, playLine, positionFromFen, sanLine, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { materialBalance, pinnedBy } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { formatScore, GRADE_THRESHOLDS, negateScore, scoreToCp } from '@chess-coach/shared/grader';
import type { Turn } from '@chess-coach/shared/traits';
import type { Db } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { gameLine, outcome } from './lately.ts';
import { ownRows, type OwnGame } from './player-picture.ts';
import type { KeptBack } from './quick-look.ts';
import { keptTurns } from './turns.ts';

/** What a move is, before the move and just after it. Squares and ranks as the Player sees them: rank 1 is their own first. */
const ABOUT_A_MOVE = {
  piece: "'pawn', 'knight', 'bishop', 'rook', 'queen' or 'king'",
  from_file: "'a' to 'h'", from_rank: '1 to 8 from the side of who moves: 1 is their own first rank',
  to_file: "'a' to 'h'", to_rank: '1 to 8 from the side of who moves',
  takes: 'what it takes, or null',
  takes_back: '1 if it takes on the square where the opponent just took',
  pawn_guards: 'how many enemy pawns guard the square it goes to', guards: 'how many enemy pieces and pawns do',
  castles: "'short', 'long' or null",
  gives_check: '1 or 0',
  attacks: "enemy pieces it attacks from its new square, such as 'queen,bishop', or ''",
  moved_before: 'how many times this same piece has moved in the game before',
  was_attacked: '1 if an enemy piece attacked it where it stood',
  frees_pin: "own piece that was pinned and is no longer, such as 'knight', or null",
  kicks_pinner: '1 if it attacks a piece that pins one of theirs',
  makes_doubled: '1 if it leaves them with doubled pawns they did not have', makes_isolated: '1 the same for an isolated pawn',
  towards_centre: '1 if a pawn takes towards the centre, 0 if away from it, otherwise null',
} as const;
type AboutAMove = Record<keyof typeof ABOUT_A_MOVE, string | number | null>;

const ABOUT_THE_TURN = {
  game: 'number of the game', move: 'number of the move', color: "'white' or 'black'", result: "'won', 'lost' or 'drew'",
  loss: 'what the move gave up of their winning chances, 0 to 1: a mistake from 0.2; null once the game was as good as won or lost',
  queens: '1 while both queens are on the board', pieces: 'knights, bishops, rooks and queens on the board, both sides: 14 at the start',
  ahead: 'their material less the opponent’s, in pawns', castled: "'short', 'long' or null: whether they have castled already",
  opponent_castled: 'the same', ever_castles: '1 if they castle at some point in this game',
  they_moved: 'the opponent’s last piece', they_took: 'what it took, or null',
} as const;

export const MOVE_COLUMNS = [...Object.entries(ABOUT_THE_TURN), ...Object.entries(ABOUT_A_MOVE)].map(([name, says]) => `${name}: ${says}`).join('\n');

const FILES = 'abcdefgh';
const pawnFiles = (squares: Iterable<number>) => [...squares].map((s) => s & 7);
const doubled = (f: number[]) => f.length - new Set(f).size;
const isolated = (f: number[]) => f.filter((x) => !f.includes(x - 1) && !f.includes(x + 1)).length;

function pins(fen: string, side: Side) {
  const { board } = positionFromFen(fen);
  const sliders = board.bishop.union(board.rook).union(board.queen).intersect(board[otherSide(side)]);
  return [...sliders].flatMap((sq) => {
    const pin = pinnedBy(fen, makeSquare(sq));
    return pin ? [{ by: makeSquare(sq), piece: pin.piece }] : [];
  });
}

function aboutMove({ fenBefore: fen, uci, fenAfter }: PlayedMove, last: PlayedMove | undefined, movedBefore: number): AboutAMove {
  const pos = positionFromFen(fen);
  const { turn: side, board } = pos;
  const them = otherSide(side);
  const m = parseUci(uci) as { from: number; to: number };
  const piece = board.get(m.from)!;
  const castles = piece.role === 'king' && Math.abs((m.from & 7) - (m.to & 7)) > 1 ? ((m.to & 7) > (m.from & 7) ? 'short' : 'long') : null;
  const after = positionFromFen(fenAfter);
  const rankOf = (sq: number) => (side === 'white' ? (sq >> 3) + 1 : 8 - (sq >> 3));
  const taken = castles ? undefined : (board.get(m.to)?.role ?? (piece.role === 'pawn' && (m.from & 7) !== (m.to & 7) ? 'pawn' : undefined));
  const guards = [...after.board[them]].filter((sq) => attacks(after.board.get(sq)!, sq, after.board.occupied).has(m.to));
  const reach = castles ? [] : [...attacks(after.board.get(m.to)!, m.to, after.board.occupied).intersect(after.board[them])];
  const [pinned, still] = [pins(fen, side), pins(fenAfter, side)];
  const freed = pinned.find((p) => !still.some((s) => s.piece.square === p.piece.square) && p.piece.square !== makeSquare(m.from));
  const [mine, now] = [pawnFiles(board.pawn.intersect(board[side])), pawnFiles(after.board.pawn.intersect(after.board[side]))];
  const middle = (f: number) => Math.min(f, 7 - f);
  return {
    piece: piece.role, from_file: FILES[m.from & 7]!, from_rank: rankOf(m.from), to_file: FILES[m.to & 7]!, to_rank: rankOf(m.to),
    takes: taken ?? null, takes_back: taken && last?.uci.slice(2, 4) === makeSquare(m.to) && last.san.includes('x') ? 1 : 0,
    pawn_guards: guards.filter((sq) => after.board.get(sq)!.role === 'pawn').length, guards: guards.length,
    castles, gives_check: after.isCheck() ? 1 : 0,
    attacks: reach.map((sq) => after.board.get(sq)!.role).filter((r) => r !== 'king' && r !== 'pawn').join(','),
    moved_before: movedBefore,
    was_attacked: [...board[them]].some((sq) => attacks(board.get(sq)!, sq, board.occupied).has(m.from)) ? 1 : 0,
    frees_pin: freed?.piece.role ?? null,
    kicks_pinner: pinned.some((p) => reach.some((sq) => makeSquare(sq) === p.by)) ? 1 : 0,
    makes_doubled: doubled(now) > doubled(mine) ? 1 : 0, makes_isolated: isolated(now) > isolated(mine) ? 1 : 0,
    towards_centre: piece.role === 'pawn' && taken ? (middle(m.to & 7) > middle(m.from & 7) ? 1 : 0) : null,
  };
}

const COLUMNS = [...Object.keys(ABOUT_THE_TURN), ...Object.keys(ABOUT_A_MOVE)];
type Row = Record<string, string | number | null>;

/** A finished game never changes, and to read a few hundred of them takes a second or two. */
const known = new WeakMap<Db, Map<number, Row[]>>();

/** All the Player's moves in one game. Only those made while it was still open have a turn, and so a loss. */
function rowsOf(g: OwnGame, turns: ReadonlyMap<number, Turn>): Row[] {
  const line = playLine(g.start_fen, g.moves.split(' '));
  const castlesAt = (side: Side) => line.findIndex((m) => turnOf(m.fenBefore) === side && m.san.startsWith('O-O'));
  const [own, theirs] = [castlesAt(g.player_side), castlesAt(otherSide(g.player_side))];
  const wing = (at: number, before: number) => (at >= 0 && at < before ? (line[at]!.san.startsWith('O-O-O') ? 'long' : 'short') : null);
  const moved = new Map<string, number>(); // how often the piece now on a square has moved
  return line.flatMap((m, i) => {
    const [from, to] = [m.uci.slice(0, 2), m.uci.slice(2, 4)];
    const before = moved.get(from) ?? 0;
    moved.delete(from);
    moved.set(to, before + 1);
    if (turnOf(m.fenBefore) !== g.player_side) return [];
    const turn = turns.get(i + 1);
    const { board } = positionFromFen(m.fenBefore);
    const last = line[i - 1];
    const they = last && positionFromFen(last.fenBefore).board;
    return [{
      game: g.id, ply: i + 1, move: moveNumberOf(m.fenBefore), color: g.player_side, result: outcome(g), loss: turn?.loss ?? null, elsewhere: turn?.left === 'already' ? 1 : 0,
      queens: board.queen.intersect(board.white).nonEmpty() && board.queen.intersect(board.black).nonEmpty() ? 1 : 0,
      pieces: board.occupied.diff(board.pawn).diff(board.king).size(), ahead: materialBalance(m.fenBefore, g.player_side),
      castled: wing(own, i), opponent_castled: wing(theirs, i), ever_castles: own >= 0 ? 1 : 0,
      they_moved: last ? they!.get(parseSquare(last.uci.slice(0, 2))!)!.role : null,
      they_took: last?.san.includes('x') ? (they!.get(parseSquare(last.uci.slice(2, 4))!)?.role ?? 'pawn') : null,
      ...aboutMove(m, last, before),
    }];
  });
}

/** A condition is made of columns, values and these words, so it can do nothing but compare. */
const WORDS = new Set(['and', 'or', 'not', 'in', 'is', 'null', 'like', 'between', ...COLUMNS]);
function strangerIn(condition: string): string | undefined {
  const bare = condition.replace(/'[^']*'/g, ' ');
  return bare.match(/[a-z_]\w*/gi)?.find((w) => !WORDS.has(w.toLowerCase())) ?? bare.match(/[^\w\s()=<>!,.+*-]/)?.[0];
}

interface Found { game: number; ply: number; loss: number | null; elsewhere: 0 | 1 }
interface Judged extends Found { loss: number }

/** So many games are read, from the newest back: 200 take a second the first time. */
const NEWEST = 500;
/** How many examples of each kind the Coach reads. */
const EXAMPLES = 2;
/** So many sound moves are looked at for those where another move was clearly worse. */
const LOOKED_AT = 5;
/** How far the Engine's lines go. */
const PLIES = 6;

export interface MoveQuestion { where: string; instead?: string | undefined }

const capped = (s: Score) => Math.max(-1000, Math.min(1000, scoreToCp(s)));

/**
 * The Player's moves that fit, for the Coach to read. `waiting` are moves that Second chances may still ask about: of
 * those the better move isn't told, and with `quiet` they are no example at all.
 */
export async function findMoves(app: AppContext, { where, instead }: MoveQuestion, waiting: KeptBack, quiet: boolean, signal?: AbortSignal): Promise<string> {
  for (const condition of [where, instead]) {
    const word = condition && strangerIn(condition);
    if (word) return `That didn't fit: "${word}" is no column. Write only a condition on the columns.`;
  }
  const kept = keptTurns(app.db);
  const games = new Map(ownRows(app.db, -1).filter((g) => kept.get(g.id)?.turns.length).slice(0, NEWEST).map((g) => [g.id, g]));
  if (!games.size) return 'None of their games was looked through move by move yet.';
  const rows = known.get(app.db) ?? new Map<number, Row[]>();
  known.set(app.db, rows);
  // In a database that holds nothing else.
  const table = new DatabaseSync(':memory:');
  try {
    const columns = ['ply', 'elsewhere', ...COLUMNS];
    table.exec(`CREATE TABLE moves (${columns.join(', ')}); BEGIN`);
    const insert = table.prepare(`INSERT INTO moves VALUES (${columns.map(() => '?').join(', ')})`);
    let fresh = 0;
    for (const [id, g] of games) {
      if (!rows.has(id) && ++fresh % 10 === 0) await setImmediate(); // the app answers others meanwhile
      if (!rows.has(id)) rows.set(id, rowsOf(g, new Map(kept.get(id)!.turns.map((t) => [t.ply, t]))));
      for (const row of rows.get(id)!) insert.run(...columns.map((c) => row[c]!));
    }
    table.exec('COMMIT');
    const select = (condition: string) => table.prepare(`SELECT game, ply, loss, elsewhere FROM moves WHERE (${condition})`).all() as unknown as Found[];
    const [found, others, all] = [select(where), instead ? select(instead) : undefined, select('1')];
    if (!found.length) return `None of the ${all.length} moves in ${games.size} games fits.`;
    return [
      `Fits: ${share(found, all, games.size)}.${others ? ` Instead: ${share(others, all, games.size)}.` : ''} Moves without a capture are harder than taking back, so a somewhat higher share alone doesn't make an idea bad.`,
      ...await examples(app, found, games, waiting, quiet, signal),
    ].join('\n');
  } catch (err) {
    if (err instanceof Error && 'errcode' in err) return `That didn't fit: ${err.message}`;
    throw err;
  } finally {
    table.close();
  }
}

const judged = (of: readonly Found[]) => of.filter((m): m is Judged => m.loss !== null);
const mistakesOf = (of: readonly Found[]) => judged(of).filter((m) => m.loss >= GRADE_THRESHOLDS.Mistake);
const inHundred = (n: number, of: number) => `${Math.round((100 * n) / Math.max(1, of))} in 100`;

function share(of: readonly Found[], all: readonly Found[], games: number): string {
  const [wrong, total] = [mistakesOf(of).length, mistakesOf(all).length];
  const elsewhere = mistakesOf(of).filter((m) => m.elsewhere).length;
  const open = judged(of).length;
  const decided = of.length - open;
  const often = `${of.length} of their ${all.length} moves, in ${new Set(of.map((m) => m.game)).size} of all ${games} games, with White and with Black`;
  if (!open) return `${often}, each once the game was as good as won or lost, where moves aren't judged`;
  return `${often}. ${decided ? `${decided} came once the game was as good as won or lost, where moves aren't judged. Of the other ${open}, ` : ''}${wrong} were a mistake: ${inHundred(wrong, open)}, where it is ${inHundred(total, judged(all).length)} for all their moves. That is ${wrong} of the ${total} mistakes they made in all${elsewhere ? `. In ${elsewhere} of the ${wrong} something of theirs could be taken before the move already, so the move itself wasn't the trouble` : ''}`;
}

async function examples(app: AppContext, found: readonly Found[], games: ReadonlyMap<number, OwnGame>, waiting: KeptBack, quiet: boolean, signal?: AbortSignal): Promise<string[]> {
  const engine = app.desktopEngine;
  const played = ({ game, ply }: Found) => playLine(games.get(game)!.start_fen, games.get(game)!.moves.split(' ').slice(0, ply)).at(-1)!;
  const line = (fen: string, l: { score: Score; pv: readonly string[] } | undefined, turned = false) => (l ? `${sanLine(fen, l.pv.slice(0, PLIES)).join(' ')} (${formatScore(turned ? negateScore(l.score) : l.score)} for the Player)` : 'nothing, as the game is over');
  const example = async (f: Found, sound: boolean): Promise<string> => {
    const g = games.get(f.game)!;
    const m = played(f);
    const other = async () => (await engine.analyse(m.fenBefore, 2, signal)).lines.find((l) => l.pv[0] !== m.uci);
    const [after, better] = await Promise.all([
      engine.analyse(m.fenAfter, 1, signal),
      waiting(f.game, f.ply) ? 'Second chances may ask what was better, so it isn’t told here.' : other().then((l) => `${sound ? 'The best other move was' : 'Better was'} ${line(m.fenBefore, l)}.`),
    ]);
    return `${gameLine(g, app.clock.now())}. ${moveLabel(m.fenBefore, m.san)}${sound ? '' : '?'} The Player has ${SIDE_NAMES[g.player_side]}. Position before it: ${m.fenBefore}. After it the engine goes on ${line(m.fenAfter, after.lines[0], true)}. ${better}`;
  };
  // Some from the whole time, and of those the ones where it mattered: the next best move is clearly worse.
  const sound = judged(found).filter((m) => m.loss < 0.02 && !waiting(m.game, m.ply));
  const some = sound.filter((_, i) => i % Math.ceil(sound.length / LOOKED_AT) === 0);
  const mattered = await Promise.all(some.map(async (f) => {
    const m = played(f);
    const [best, next] = (await engine.glance(m.fenBefore, 2, signal)).lines;
    return { f, by: best?.pv[0] === m.uci && next ? capped(best.score) - capped(next.score) : 0 };
  }));
  const right = mattered.sort((a, b) => b.by - a.by).slice(0, EXAMPLES).map(({ f }) => f);
  const wrong = mistakesOf(found).filter((m) => !quiet || !waiting(m.game, m.ply)).sort((a, b) => a.elsewhere - b.elsewhere || b.loss - a.loss).slice(0, EXAMPLES + 1);
  const [soundOnes, wrongOnes] = await Promise.all([Promise.all(right.map((f) => example(f, true))), Promise.all(wrong.map((f) => example(f, false)))]);
  return [
    ...(soundOnes.length ? ['Where it was sound, for example:', ...soundOnes] : []),
    ...(wrongOnes.length ? ['Where it was a mistake, the worst ones. The reason may be another one: read the lines.', ...wrongOnes] : []),
  ];
}
