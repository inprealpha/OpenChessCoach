// Grades every move of a game with any Engine implementation.
import { INITIAL_FEN, endingOf, legalMoves, outcomeOf, outcomeOfLine, piecesOf, playLine, playUci, positionFromFen, positionKey, recordedGameStatus, SIDE_NAMES, startPositionKey, turnOf, uciToSan, type Side } from './chess.ts';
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
  /** The move that brings a position up a third time, which is a draw: this one, or the opponent's answer where this one was better than a draw. */
  repeats?: string;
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
  /** As in a candidate: the move played draws by repetition, or lets the opponent. */
  repeats?: string;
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

/** History behind a draw score. A FEN search alone can still show a win where a position comes up a third time. */
export function drawExplanation(graded: readonly GradedMove[], ply: number): string | undefined {
  const move = graded[ply - 1];
  const start = graded[0]?.fenBefore;
  return move && start ? drawnBy({ startFen: start, moves: graded.slice(0, ply - 1) }, move, graded[ply]?.uci) : undefined;
}

/** The same for one `move` after the `game` before it, and `next`, what the opponent did. */
export function drawnBy(game: GameSoFar, move: GradedMove, next?: string): string | undefined {
  if (move.playedScore.cp !== 0) return;
  const start = game.startFen;
  const position = positionFromFen(move.fenAfter);
  if (position.isEnd()) return; // mate, stalemate or insufficient material takes precedence
  const key = positionKey(move.fenAfter);
  const times = Number(startPositionKey(start) === key) + [...game.moves, move].filter((m) => positionKey(m.fenAfter) === key).length;
  if (times >= 5) return `${move.san} draws the game automatically by fivefold repetition.`;
  if (position.halfmoves >= 150) return `${move.san} draws the game automatically under the 75-move rule.`;
  const answer = move.repeats !== undefined && move.repeats !== move.uci ? uciToSan(move.fenAfter, move.repeats) : undefined;
  if (times < 3 && position.halfmoves < 100 && !answer) return;
  const rule = times >= 3 ? 'by threefold repetition' : 'under the 50-move rule';
  const claim = answer
    ? `${move.san} lets ${SIDE_NAMES[position.turn]} repeat the position a third time with ${answer}, which is a draw.`
    : `After ${move.san}, ${SIDE_NAMES[position.turn]} can claim a draw ${rule}.`;
  const continued = next !== undefined && next !== move.repeats ? ' The game continued instead.' : '';
  const best = move.candidates[0];
  if (!best || best.uci === move.uci || (best.score.mate ?? 0) <= 0) return claim + continued;
  const alternative = numberedMoves(move.fenBefore, best.pv.slice(0, 5));
  // Don't claim a mate if the alternative would also let the opponent draw first.
  if (!alternative.at(-1)?.san.endsWith('#') || alternative.slice(0, -1).some((_, i) =>
    outcomeOfLine(start, [...game.moves, ...alternative.slice(0, i + 1)]))) return claim + continued;
  return `${claim}${continued} One winning line was ${alternative.map((m) => m.label).join(' ')}.`;
}

/**
 * Grades one move given the analyses of the positions before and after it. The Engine analyses bare
 * positions, which don't show a repetition. With the game so far, a move that brings a position up a
 * third time is scored as the draw it is, and one after which the opponent can do so is worth no more.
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
  const twice = cameUpTwice(game);
  const candidates = candidatesInGame(before, game, twice);
  const best = candidates[0];
  if (!best) throw new Error(`No Engine candidates for ${before.fen}`);
  const { score: playedScore, repeats } = candidates.find((c) => c.uci === played.uci)
    ?? inGame(before.fen, { uci: played.uci, san: played.san, score: scoreAfterMove(played.fenAfter, after, twice), pv: [played.uci] }, twice);
  const givesMate = outcomeOf(played.fenAfter)?.reason === 'checkmate';
  const { grade, winLoss } = gradeMove({ best: best.score, played: playedScore, isTopMove: best.uci === played.uci, givesMate, ending: endingOf(played.fenAfter) });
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
    ...(repeats ? { repeats } : {}),
  };
}

/** The positions that came up twice in the game so far: once more is a draw. */
function cameUpTwice(game: GameSoFar | undefined): ReadonlySet<string> {
  if (!game) return new Set();
  const keys = [startPositionKey(game.startFen), ...game.moves.map((m) => positionKey(m.fenAfter))];
  return new Set(keys.filter((key, i) => keys.indexOf(key) !== i));
}

/** The legal moves that bring a position up a third time. */
function drawingMoves(fen: string, twice: ReadonlySet<string>): string[] {
  return twice.size ? legalMoves(fen).filter((uci) => twice.has(positionKey(playUci(fen, uci)!.fenAfter))) : [];
}

/** A candidate with what the Engine can't see on a bare position: that it ends the game in a draw, or lets the opponent. Its line ends there. */
function inGame(fen: string, c: Candidate, twice: ReadonlySet<string>): Candidate {
  const m = playUci(fen, c.uci);
  const outcome = m && outcomeOf(m.fenAfter);
  if (!m || outcome?.winner) return c;
  const draw = { ...c, score: { cp: 0 }, pv: [c.uci] };
  if (outcome) return draw;
  if (twice.has(positionKey(m.fenAfter))) return { ...draw, repeats: c.uci };
  // Behind, the opponent has better than a draw.
  const [answer] = scoreOrder(c.score) > 0 ? drawingMoves(m.fenAfter, twice) : [];
  return answer ? { ...draw, pv: [c.uci, answer], repeats: answer } : c;
}

/** The Engine's candidates as this game makes them, best first, with a draw by repetition that it didn't list where everything else is worse. */
export function candidatesInGame(before: Analysis, game: GameSoFar | undefined, twice = cameUpTwice(game)): Candidate[] {
  const listed = candidatesFrom(before);
  const out = listed.map((c) => inGame(before.fen, c, twice));
  if (out.every((c) => scoreOrder(c.score) < 0)) {
    for (const uci of drawingMoves(before.fen, twice)) out.push({ uci, san: uciToSan(before.fen, uci)!, score: { cp: 0 }, pv: [uci], repeats: uci });
  }
  // The Engine lists its lines best first; only a rescored one moves.
  return out.length === listed.length && out.every((c, i) => c === listed[i]) ? out : out.sort((a, b) => scoreOrder(b.score) - scoreOrder(a.score));
}
/** Orders scores from the side to move's point of view: a mate for it first, sooner first, then centipawns, then a mate against it. */
function scoreOrder(score: Score): number {
  if (score.mate === undefined) return score.cp;
  return score.mate > 0 ? 1e6 - score.mate : -1e6 - score.mate;
}

function scoreAfterMove(fenAfter: string, after: Analysis | undefined, twice: ReadonlySet<string>): Score {
  const outcome = outcomeOf(fenAfter);
  if (outcome?.reason === 'checkmate') return { mate: 1 };
  if (outcome || twice.has(positionKey(fenAfter))) return { cp: 0 };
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
