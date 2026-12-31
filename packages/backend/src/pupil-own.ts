// The Player's own turns, for what they teach their pupil to be tried on: where they played well and their rule would not have.
// Only turns where they did well: their mistakes are Second chances' to ask about.
import { INITIAL_FEN, legalMoves, otherSide, playLine } from '@chess-coach/shared/chess';
import type { PupilPlace } from '@chess-coach/shared/pupil';
import type { Db } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { ownRows } from './player-picture.ts';
import { PupilTurns, type PupilPosition, type PupilRule } from './pupil-moves.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import { keptTurns } from './turns.ts';

/** Three rules in four go wrong somewhere in so many of a Player's turns. To read them takes two seconds, on a slow computer eight. */
const TURNS = 300;
/** Of one game. */
const A_GAME = 3;
/** Before that everybody plays the same moves. */
const FROM_PLY = 9;
/** They gave up less than this of their winning chances. */
const WELL = 0.05;

interface Own { turns: PupilTurns; positions: PupilPosition[]; games: NonNullable<PupilPlace['game']>[] }
const read = new WeakMap<Db, { newest: number; own: Promise<Own> }>();

/** Read again only when another game has been looked through. */
export function ownTurns({ db }: Pick<AppContext, 'db'>): Promise<Own> {
  const kept = keptTurns(db);
  const newest = Math.max(0, ...kept.keys());
  const known = read.get(db);
  if (known?.newest === newest) return known.own;
  const positions: PupilPosition[] = [];
  const games: Own['games'] = [];
  for (const g of ownRows(db)) {
    if (positions.length >= TURNS) break;
    const well = g.start_fen === INITIAL_FEN ? (kept.get(g.id)?.turns ?? []).filter((t) => t.ply >= FROM_PLY && t.loss < WELL) : [];
    const moves = g.moves.split(' ');
    // Spread over the game, the same ones each time.
    for (let i = 0; i < Math.min(A_GAME, well.length); i++) {
      const { ply } = well[Math.floor(((i + (g.id % 7) / 7) * well.length) / A_GAME)] ?? well.at(-1)!;
      const line = playLine(INITIAL_FEN, moves.slice(0, ply));
      positions.push({ game: moves.slice(0, ply - 1).join(' '), moves: legalMoves(line.at(-1)!.fenBefore).map((uci) => `${uci}:0`).join(' '), plays: line.at(-1)!.uci });
      games.push({ id: g.id, ply, against: g[otherSide(g.player_side)] });
    }
  }
  const own = PupilTurns.read(positions).then((turns) => ({ turns, positions, games }));
  read.set(db, { newest, own });
  return own;
}

/** A turn of theirs that the rules would have played another way: the likeliest moves first, as they keep it. */
export interface OwnTurn { position: PupilPosition; fen: string; game: NonNullable<PupilPlace['game']>; bad: string }

/** Turns where the rules would have had them play something else, those where that leaves something to be taken first. */
export async function* otherwiseIn(app: AppContext, rules: readonly PupilRule[], signal: AbortSignal): AsyncGenerator<OwnTurn> {
  const { turns, positions, games } = await ownTurns(app);
  const rating = knownPlayerMaiaRating(app.db);
  const leaves = (told: { row: { leaves: string | number | null } }[]) => told.filter((m) => Number(m.row.leaves) >= 3).length / told.length;
  const changed = turns.toldBy(rules).map((told, i) => ({ i, told })).filter(({ i, told }) => !told.includes(turns.turns[i]!.plays));
  for (const { i, told } of changed.sort((a, b) => leaves(b.told) - leaves(a.told))) {
    signal.throwIfAborted();
    const position = positions[i]!;
    const people = await app.temptingMoves.shares({ startFen: INITIAL_FEN, moves: position.game.split(' '), count: 100, signal, ...(rating ? { rating } : {}) });
    const likely = [...new Set([...people.map((p) => p.uci), ...turns.turns[i]!.moves.map((m) => m.uci)])];
    const bad = likely.find((uci) => told.some((m) => m.uci === uci));
    // Without Maia-3 nobody knows which of several moves they would have chosen.
    if (!bad || (told.length > 1 && !people.some((p) => p.uci === bad))) continue;
    yield { position: { ...position, moves: likely.map((uci) => `${uci}:0`).join(' ') }, fen: turns.turns[i]!.fen, game: games[i]!, bad };
  }
}
