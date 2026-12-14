// A Player's two sound moves can reach the same board in either order, but only if the opponent
// cooperates. Look for a reason on the board first. The desktop Engine then checks that exact reply.
import type { Role } from 'chessops/types';
import { candidatesFrom, type Candidate, type GradedMove } from './analysis.ts';
import { isValidFen, legalMoves, outcomeOfLine, playLine, playUci, positionKey, turnOf, type PlayedMove, type Side } from './chess.ts';
import { readLine, type LinePly } from './coach/explain.ts';
import type { Analysis, Score } from './engine.ts';
import { GRADE_THRESHOLDS, negateScore, scoreToCp, winningChances } from './grader.ts';

type Order = [PlayedMove, PlayedMove, PlayedMove];

interface Orders {
  /** The first move's 1-based ply in the Review. History ends just before that move. */
  ply: number;
  side: Side;
  history: { startFen: string; moves: readonly PlayedMove[] };
  played: Order;
  swapped: Order;
  /** The Player's two actual moves, each scored for the Player. */
  firstScore: Score;
  laterScore: Score;
}

type Contrast =
  // The very same reply is legal later, but now the first piece can take the replying piece.
  | { kind: 'defended' | 'mate'; laterReply: PlayedMove; answer: PlayedMove }
  // The interruption takes what the first move moved, or moves what the first move took.
  | { kind: 'moved' | 'escaped'; piece: Role; square: string };

interface Interruption {
  reply: PlayedMove;
  contrast: Contrast;
}

export interface MoveOrderCandidate extends Orders {
  /** Local differences only. Do not offer one until the Engine has checked it. */
  interruptions: Interruption[];
}

export interface MoveOrder extends Orders, Interruption {
  /** The Player's score from a separate search with the interruption on the board. */
  replyScore: Score;
  /** The opponent's candidates and scores after the premature move. */
  replies: Candidate[];
}

const VALUE: Record<Role, number> = { pawn: 1, bishop: 3, knight: 3, rook: 5, queen: 9, king: 0 };
const priority = { mate: 0, defended: 1, moved: 2, escaped: 3 };

function gain(move: LinePly): number {
  return (move.captured ? VALUE[move.captured] : 0) + (move.promotion ? VALUE[move.promotion] - 1 : 0);
}

// Leave room for search noise even when the game is decided and the Grader's curve is flat.
function sound(best: Score, played: Score): boolean {
  return scoreToCp(best) - scoreToCp(played) <= 50 && winningChances(best) - winningChances(played) < GRADE_THRESHOLDS.Inaccuracy;
}

function costly({ firstScore, laterScore }: Pick<Orders, 'firstScore' | 'laterScore'>, score: Score): boolean {
  return scoreToCp(firstScore) - scoreToCp(score) >= 150 && scoreToCp(laterScore) - scoreToCp(score) >= 100
    && winningChances(firstScore) - winningChances(score) >= GRADE_THRESHOLDS.Mistake;
}

/** Another reply in the Engine's list can also hurt. Only the featured one has the board explanation. */
export function isInterruption(order: MoveOrder, reply: Candidate): boolean {
  const listed = order.replies.find(c => c.uci === reply.uci);
  return !!listed && costly(order, negateScore(listed.score));
}

function ends(history: Orders['history'], line: PlayedMove[]) {
  return outcomeOfLine(history.startFen, [...history.moves, ...line]);
}

function sameMove(a: LinePly, b: LinePly): boolean {
  return a.role === b.role && a.captured === b.captured && a.capturedAt === b.capturedAt;
}

/**
 * Test the same capture on both boards. Require a new, legal recapture by the piece that moved
 * first. This rules out a defence that was there all along or came only from the opponent's move.
 */
function recapture(order: Orders, first: LinePly, reply: LinePly, mate: boolean): Contrast | undefined {
  const fen = order.played[2].fenAfter;
  const [later] = readLine(fen, [reply.uci]);
  if (!later || !sameMove(reply, later)) return;
  const [laterReply, answer] = playLine(fen, [reply.uci, first.to + reply.to]);
  if (!laterReply || !answer || playUci(reply.fenAfter, answer.uci)) return;
  if (ends(order.history, [...order.played, laterReply]) || ends(order.history, [...order.played, laterReply, answer])) return;
  return { kind: mate ? 'mate' : 'defended', laterReply, answer };
}

function difference(order: Orders, first: LinePly, early: LinePly, reply: LinePly & PlayedMove): Contrast | undefined {
  if (reply.san.endsWith('#')) return recapture(order, first, reply, true);

  const loss = gain(reply) - gain(early);
  const escape = first.captured && first.capturedAt === reply.from && gain(first) >= gain(early) + 2;
  if (loss < 2 && !escape) return;
  const interrupted = [order.swapped[0], reply];
  if (ends(order.history, interrupted)) return;
  // Even giving full credit for *any* immediate capture or promotion, there must still be a
  // difference of at least two pawns. This is a screen, never a claim of permanent material loss.
  const gap = loss + (escape ? gain(first) : 0);
  for (const uci of legalMoves(reply.fenAfter)) {
    const [answer] = readLine(reply.fenAfter, [uci]);
    // A cheap attacker taking an expensive piece can pass the material test even when the
    // supposed new defender could take it back from its original square all along.
    if (!answer || gain(answer) > gap - 2 || answer.capturedAt === reply.to) return;
    if (ends(order.history, [...interrupted, { ...answer, fenBefore: reply.fenAfter }])) return;
  }
  if (escape && first.captured) return { kind: 'escaped', piece: first.captured, square: first.to };
  if (reply.capturedAt === first.from) return { kind: 'moved', piece: first.role, square: first.from };
  return recapture(order, first, reply, false);
}

function discover(history: Orders['history'], played: Order, firstScore: Score, laterScore: Score): MoveOrderCandidate | undefined {
  const [first, between, last] = played;
  const fen = first.fenBefore;
  const [early, middle, late] = playLine(fen, [last.uci, between.uci, first.uci]);
  if (!early || !middle || !late || positionKey(last.fenAfter) !== positionKey(late.fenAfter)) return;
  const swapped: Order = [early, middle, late];
  // Equal piece placement, turn, castling rights and legal en passant. The move counters and
  // histories may differ, so check every prefix for repetition, the fifty-move rule and other ends.
  for (const path of [played, swapped]) {
    if (path.some((_, i) => ends(history, path.slice(0, i + 1)))) return;
  }
  const [a, b, c] = readLine(fen, played.map(m => m.uci));
  const [x, y, z] = readLine(fen, swapped.map(m => m.uci));
  if (!a || !b || !c || !x || !y || !z || !sameMove(a, z) || !sameMove(b, y) || !sameMove(c, x)) return;
  const orders: Orders = { ply: history.moves.length + 1, side: a.side, history, played, swapped, firstScore, laterScore };
  const interruptions: Interruption[] = [];
  for (const uci of legalMoves(early.fenAfter)) {
    if (uci === between.uci) continue;
    const [move] = readLine(early.fenAfter, [uci]);
    if (!move) continue;
    const reply = { ...move, fenBefore: early.fenAfter };
    const contrast = difference(orders, a, x, reply);
    if (contrast) interruptions.push({ reply, contrast });
  }
  if (!interruptions.length) return;
  interruptions.sort((l, r) => priority[l.contrast.kind] - priority[r.contrast.kind]);
  return { ...orders, interruptions };
}

/** Local, deterministic discovery. This never asks the Engine or changes the Review. */
export function moveOrderCandidates(moves: readonly GradedMove[], side: Side): MoveOrderCandidate[] {
  const startFen = moves[0]?.fenBefore;
  if (!startFen || !isValidFen(startFen)) return [];
  const line = playLine(startFen, moves.map(m => m.uci));
  if (line.length !== moves.length || moves.some((m, i) => m.ply !== i + 1 || m.side !== turnOf(m.fenBefore)
    || m.fenBefore !== line[i]?.fenBefore || m.fenAfter !== line[i]?.fenAfter)) return [];
  const orders: MoveOrderCandidate[] = [];
  for (let i = 0; i + 2 < moves.length; i++) {
    const first = moves[i];
    const last = moves[i + 2];
    if (outcomeOfLine(startFen, line.slice(0, i))) break;
    if (!first || !last || first.side !== side) continue;
    if (![first, last].every(m => (m.grade === 'Best' || m.grade === 'Good') && m.candidates[0] && sound(m.candidates[0].score, m.playedScore))) continue;
    // A saved score can rule the swap out. Absence from the top five tells us nothing about cost.
    const known = first.candidates.find(c => c.uci === last.uci);
    if (known && !costly({ firstScore: first.playedScore, laterScore: last.playedScore }, known.score)) continue;
    const order = discover({ startFen, moves: line.slice(0, i) }, line.slice(i, i + 3) as Order, first.playedScore, last.playedScore);
    if (order) orders.push(order);
  }
  const rank = (o: MoveOrderCandidate) => priority[(o.interruptions[0] as Interruption).contrast.kind];
  return orders.sort((a, b) => rank(a) - rank(b));
}

function checked(order: MoveOrderCandidate, choice: Interruption, replies: Candidate[], replyScore: Score, defence?: Candidate): MoveOrder | undefined {
  const { reply, contrast } = choice;
  const line = replies.find(c => c.uci === reply.uci);
  if (!line || !costly(order, negateScore(line.score)) || !costly(order, replyScore)) return;
  if ('answer' in contrast && (defence?.uci !== contrast.answer.uci || !sound(order.laterScore, defence.score))) return;
  const { interruptions: _, ...orders } = order;
  return { ...orders, reply, contrast, replies, replyScore };
}

const SEARCH_LIMIT = 4;

/** At most four desktop searches in total. A connection failure belongs to the caller. */
export async function checkMoveOrder(orders: readonly MoveOrderCandidate[], analyse: (fen: string) => Promise<Analysis>): Promise<MoveOrder | undefined> {
  let remaining = SEARCH_LIMIT;
  async function search(fen: string): Promise<Candidate[]> {
    if (!remaining) return [];
    remaining--;
    const analysis = await analyse(fen);
    return analysis.fen === fen ? candidatesFrom(analysis) : [];
  }
  for (const order of orders) {
    if (remaining < 2) break;
    const early = order.swapped[0];
    // Bare Engine positions know nothing about prior repetitions. Leave draws out.
    const replies = (await search(early.fenAfter)).filter(c => {
      const reply = playUci(early.fenAfter, c.uci);
      if (!reply) return false;
      const end = ends(order.history, [early, reply]);
      return !end || end.reason === 'checkmate';
    });
    if (!replies[0] || !costly(order, negateScore(replies[0].score))) continue;
    for (const c of replies) {
      const choice = order.interruptions.find(i => i.reply.uci === c.uci);
      if (!choice || !costly(order, negateScore(c.score))) continue;
      const { reply, contrast } = choice;
      if (remaining < (contrast.kind === 'defended' ? 2 : 1)) continue;
      const score = contrast.kind === 'mate' ? { mate: 0 } : (await search(reply.fenAfter))[0]?.score;
      if (!score || !costly(order, score)) continue;
      const defence = 'answer' in contrast ? (await search(contrast.laterReply.fenAfter))[0] : undefined;
      const result = checked(order, choice, replies, score, defence);
      if (result) return result;
    }
  }
}

// Public Lichess games (CC0). The desktop's Stockfish 18 lite, depth 10, five lines, one thread.
// Keep just the moves and scores used here so Learn can start offline. The test replays both
// positions through the live search above and compares the decisions and scores.
const examples = {
  bishop: {
    fen: 'rnbqkbnr/2pp1p1p/p3p1p1/1p2P3/3P4/P7/1PP2PPP/RNBQKBNR w KQkq - 0 5',
    moves: ['g1f3', 'f8g7', 'c1g5'],
    first: [72, 72], later: [81, 54],
    replies: [['d8g5', { cp: 334 }], ['f8e7', { cp: -13 }], ['f8b4', { cp: -81 }], ['g8e7', { cp: -103 }], ['f7f6', { cp: -133 }]],
    replyScore: { cp: -363 }, defence: ['f3g5', { cp: 580 }],
  },
  mate: {
    fen: 'rnbqkbnr/ppp2ppp/3p4/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 1 3',
    moves: ['d8e7', 'd2d3', 'g8f6'],
    first: [15, 8], later: [-16, -16],
    replies: [['h5f7', { mate: 1 }], ['h5e2', { cp: -14 }], ['h5f3', { cp: -19 }], ['h5h4', { cp: -33 }], ['h5g5', { cp: -33 }]],
    replyScore: { mate: 0 }, defence: ['e7f7', { cp: 364 }],
  },
} as const;

export function moveOrderExample(name: keyof typeof examples = 'bishop'): MoveOrder {
  const { fen, moves, first, later, replies, replyScore, defence } = examples[name];
  const line = playLine(fen, moves);
  const verified = sound({ cp: first[0] }, { cp: first[1] }) && sound({ cp: later[0] }, { cp: later[1] });
  const order = verified && line.length === 3 && discover({ startFen: fen, moves: [] }, line as Order, { cp: first[1] }, { cp: later[1] });
  if (order) {
    const saved = (fen: string, [uci, score]: readonly [string, Score]): Candidate[] =>
      candidatesFrom({ fen, depth: 10, lines: [{ depth: 10, pv: [uci], score }] });
    const options = replies.flatMap(r => saved(order.swapped[0].fenAfter, r));
    const choice = order.interruptions.find(i => i.reply.uci === options[0]?.uci);
    if (choice && 'answer' in choice.contrast) {
      const answer = saved(choice.contrast.laterReply.fenAfter, defence)[0];
      const result = checked(order, choice, options, replyScore, answer);
      if (result) return result;
    }
  }
  throw new Error('Invalid move order example');
}
