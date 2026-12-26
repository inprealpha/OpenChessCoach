// Grades every move of a game with any Engine implementation.
import { INITIAL_FEN, isQueenOrRookEnding, legalMoves, outcomeOf, outcomeOfLine, piecesOf, playLine, playUci, positionFromFen, positionKey, recordedGameStatus, SIDE_NAMES, startPositionKey, turnOf, uciToSan, type Outcome, type Side } from './chess.ts';
import type { Analysis, Engine, Score } from './engine.ts';
import { numberedMoves } from './engine-lines.ts';
import { gradeMove, negateScore, standing, winningChances, type MoveGrade } from './grader.ts';
import { inLanes } from './lanes.ts';

export interface Candidate {
  uci: string;
  san: string;
  /** Score from the point of view of the side to move in the position the candidate is played from. */
  score: Score;
  /** Principal variation in UCI, starting with the candidate. */
  pv: string[];
}

export interface GradedMove {
  /** 1-based ply number in the game. */
  ply: number;
  side: Side;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  grade: MoveGrade;
  winLoss: number;
  /** Score after the played move, from the mover's point of view. */
  playedScore: Score;
  /** The Engine's candidates in the position before the move, best first. */
  candidates: Candidate[];
}

/** With at most this many pieces a score this even is a draw: the endgame tables agree on all 28 such moves in the Lessons. With more, a level game can still be won. */
const FEW_PIECES = 7;
const EVEN = 20;

/**
 * The end of the game that a move gives up: a forced checkmate, or a draw by a side that otherwise loses.
 * A draw only where it is sure: few pieces, or a line that comes back to a position it had, or would with
 * one more check, where the Engine stopped just before.
 */
export function missedEnd({ fenBefore, candidates: [best], playedScore }: Pick<GradedMove, 'fenBefore' | 'candidates' | 'playedScore'>): 'checkmate' | 'draw' | undefined {
  const now = standing(winningChances(playedScore));
  if (!best) return undefined;
  if ((best.score.mate ?? 0) > 0) return now === 'winning' ? undefined : 'checkmate';
  if (now !== 'losing' || Math.abs(best.score.cp ?? Infinity) > EVEN) return undefined;
  if (piecesOf(fenBefore).length <= FEW_PIECES) return 'draw';
  if (best.score.cp !== 0) return undefined;
  const line = [fenBefore, ...playLine(fenBefore, best.pv).map((m) => m.fenAfter)];
  const end = line.at(-1)!;
  const seen = new Set(line.map(positionKey));
  const comesBack = turnOf(end) === turnOf(fenBefore) && legalMoves(end).map((uci) => playUci(end, uci)!).some((m) => m.san.endsWith('+') && seen.has(positionKey(m.fenAfter)));
  return seen.size < line.length || comesBack ? 'draw' : undefined;
}

export interface GradeOptions {
  multiPv: number;
  depth: number;
}

export function candidatesFrom(analysis: Analysis): Candidate[] {
  const out: Candidate[] = [];
  for (const line of analysis.lines) {
    const uci = line.pv[0];
    if (!uci) continue;
    const san = uciToSan(analysis.fen, uci);
    if (!san) continue;
    out.push({ uci, san, score: line.score, pv: line.pv });
  }
  return out;
}

/** The game before a move: the position it started from and the moves that led to the move's position. */
export interface GameSoFar {
  startFen: string;
  moves: readonly { fenAfter: string }[];
}

/** History behind a draw score. A FEN search alone can still show a win after the third occurrence. */
export function drawExplanation(graded: readonly GradedMove[], ply: number): string | undefined {
  const move = graded[ply - 1];
  const start = graded[0]?.fenBefore;
  if (!move || !start || move.playedScore.cp !== 0) return;
  const position = positionFromFen(move.fenAfter);
  if (position.isEnd()) return; // mate, stalemate or insufficient material takes precedence
  const key = positionKey(move.fenAfter);
  const times = Number(startPositionKey(start) === key) + graded.slice(0, ply).filter((m) => positionKey(m.fenAfter) === key).length;
  if (times >= 5) return `${move.san} draws the game automatically by fivefold repetition.`;
  if (position.halfmoves >= 150) return `${move.san} draws the game automatically under the 75-move rule.`;
  if (times < 3 && position.halfmoves < 100) return;
  const rule = times >= 3 ? 'by threefold repetition' : 'under the 50-move rule';
  const claim = `After ${move.san}, ${SIDE_NAMES[position.turn]} can claim a draw ${rule}.`;
  const continued = ply < graded.length ? ' The game continued instead.' : '';
  const best = move.candidates[0];
  if (!best || best.uci === move.uci || (best.score.mate ?? 0) <= 0) return claim + continued;
  const alternative = numberedMoves(move.fenBefore, best.pv.slice(0, 5));
  // Don't claim a mate if the alternative would also let the opponent draw first.
  if (!alternative.at(-1)?.san.endsWith('#') || alternative.slice(0, -1).some((_, i) =>
    outcomeOfLine(start, [...graded.slice(0, ply - 1), ...alternative.slice(0, i + 1)]))) return claim + continued;
  return `${claim}${continued} One winning line was ${alternative.map((m) => m.label).join(' ')}.`;
}

/**
 * Grades one move given the analyses of the positions before and after it. With the game so far,
 * a move that brings a position up a third time is scored as a claimable draw: the Engine analyses
 * bare positions, and a position alone doesn't show a repetition.
 */
export function gradeFromAnalyses(
  ply: number,
  uci: string,
  before: Analysis,
  after: Analysis | undefined,
  game?: GameSoFar,
): GradedMove {
  const played = playLine(before.fen, [uci])[0];
  if (!played) throw new Error(`Illegal move ${uci} in ${before.fen}`);
  const ends = (m: { fenAfter: string }): Outcome => (game ? outcomeOfLine(game.startFen, [...game.moves, m]) : outcomeOf(m.fenAfter));
  const candidates = scoringDraws(before.fen, candidatesFrom(before), ends);
  const best = candidates[0];
  if (!best) throw new Error(`No Engine candidates for ${before.fen}`);
  const inCandidates = candidates.find((c) => c.uci === played.uci);
  const outcome = ends(played);
  const playedScore = inCandidates?.score ?? scoreAfterMove(outcome, played.fenAfter, after);
  const givesMate = outcome?.reason === 'checkmate';
  const { grade, winLoss } = gradeMove({ best: best.score, played: playedScore, isTopMove: best.uci === played.uci, givesMate, queenOrRookEnding: isQueenOrRookEnding(played.fenAfter) });
  return {
    ply,
    side: turnOf(before.fen),
    uci: played.uci,
    san: played.san,
    fenBefore: before.fen,
    fenAfter: played.fenAfter,
    grade,
    winLoss,
    playedScore,
    candidates,
  };
}

/** The candidates, with any that ends the game in a draw scored as one (its line ends there), best first. */
function scoringDraws(fen: string, candidates: Candidate[], ends: (m: { fenAfter: string }) => Outcome): Candidate[] {
  let changed = false;
  const out = candidates.map((c) => {
    const m = playUci(fen, c.uci);
    const outcome = m && ends(m);
    if (!outcome || outcome.winner) return c;
    changed = true;
    return { ...c, score: { cp: 0 }, pv: [c.uci] };
  });
  // The Engine lists its lines best first; only a rescored one moves.
  return changed ? out.sort((a, b) => scoreOrder(b.score) - scoreOrder(a.score)) : out;
}

/** Orders scores from the side to move's point of view: a mate for it first, sooner first, then centipawns, then a mate against it. */
function scoreOrder(score: Score): number {
  if (score.mate === undefined) return score.cp;
  return score.mate > 0 ? 1e6 - score.mate : -1e6 - score.mate;
}

function scoreAfterMove(outcome: Outcome, fenAfter: string, after: Analysis | undefined): Score {
  if (outcome?.reason === 'checkmate') return { mate: 1 };
  if (outcome) return { cp: 0 };
  const top = after?.lines[0];
  if (!top) throw new Error(`No Engine analysis after the move in ${fenAfter}`);
  return negateScore(top.score);
}

/** Grades every move of a game. Each position is analysed once, as many at a time as the Engine takes. */
export async function gradeGame(
  engine: Engine,
  ucis: readonly string[],
  options: GradeOptions,
  startFen: string = INITIAL_FEN,
  onProgress?: (done: number, total: number) => void,
): Promise<GradedMove[]> {
  const line = playLine(startFen, ucis);
  if (line.length !== ucis.length) throw new Error(`Illegal move at ply ${line.length + 1}`);
  const fens = [startFen, ...line.map((m) => m.fenAfter)];
  const seen = new Map<string, number>();
  const ends = fens.map((fen, i) => {
    const key = i ? positionKey(fen) : startPositionKey(fen);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    // The players can decline a draw by threefold repetition or the fifty-move rule.
    // Only an automatic end can make a recorded continuation invalid.
    const ended = recordedGameStatus(fen, count) === 'ended';
    if (ended && i < line.length) throw new Error(`The game continued after it ended at ply ${i}.`);
    return ended;
  });
  const analyses: (Analysis | undefined)[] = fens.map(() => undefined);
  let done = 0;
  await inLanes(fens, engine.lanes ?? 1, async (fen, i) => {
    if (!ends[i]) analyses[i] = await engine.analyse(fen, { multiPv: options.multiPv, depth: options.depth });
    onProgress?.(++done, fens.length);
  });
  const out: GradedMove[] = [];
  for (let i = 0; i < line.length; i++) {
    const before = analyses[i];
    if (!before) throw new Error(`Missing Engine analysis before ply ${i + 1}.`);
    out.push(gradeFromAnalyses(i + 1, (line[i] as { uci: string }).uci, before, analyses[i + 1], { startFen, moves: line.slice(0, i) }));
  }
  return out;
}
