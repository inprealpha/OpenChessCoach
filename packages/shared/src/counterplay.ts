// In a finished game, play the opponent's move first. The original plan
// stays available. Show the reply it allows, then try a different plan.
import { INITIAL_FEN, otherSide, turnOf, type Outcome, type PlayedMove, type Side } from './chess.ts';
import { readLine } from './coach/explain.ts';
import { advance, assessProof, assessRepair, cancelled, replay, searches, type CounterplaySource, type Position } from './counterplay-search.ts';

export { findCounterplay } from './counterplay-review.ts';
export { counterplaySession, type CounterplaySession, type CounterplaySource } from './counterplay-search.ts';

/** UCI throughout. The stored lines are examples, never an exhaustive answer key. */
export interface Counterplay {
  startFen: string;
  /** Game history up to the position BEFORE the opponent's move. */
  moves: readonly string[];
  fen: string;
  side: Side;
  /** The Player's decision in the Review, numbered from 1. */
  ply: number;
  plan: string;
  /** What the opponent actually played before the plan and, if known, after it. */
  played: string;
  gameReply?: string;
  /** One move after which the plan works and one after which it fails. */
  keep: string;
  stop: string;
  /** A possible punishment after stop + plan and a replacement for plan after stop. */
  reply: string;
  repair: string;
}

// Public Lichess games (CC0). Keep the history and the actual next move.
// In the bishop game White played Kb3, missing the chance to take the rook.
const examples = {
  castle: {
    history: 'e2e4 e7e5 d2d4 e5d4 d1d4 f7f6 e4e5 f6e5 d4e5 d8e7 e5e7 f8e7 b1c3 e7b4 f1c4 g8f6 g1f3',
    played: 'd7d6', plan: 'e1g1', gameReply: 'd6d5', keep: 'd7d6', stop: 'd7d5', reply: 'd5c4', repair: 'c4d3',
  },
  guard: {
    history: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b1c3 g8f6 d2d3 h7h6 e1g1 e8g8',
    played: 'h2h3', plan: 'a7a6', gameReply: 'a2a3', keep: 'h2h3', stop: 'c3a4', reply: 'a4c5', repair: 'c5b6',
  },
  bishop: {
    history: 'e2e4 e7e5 d1h5 d8e7 g1f3 d7d6 h5g5 e7g5 f3g5 f8e7 d2d3 b8c6 b1a3 g8f6 h2h3 e8g8 ' +
      'f1e2 c6d8 c1d2 d8e6 h3h4 e6g5 d2g5 b7b6 a3b5 a8b8 b5c7 e7d8 c7d5 f6d5 e4d5 d8g5 ' +
      'h4g5 c8f5 e1c1 e5e4 h1h3 f5h3 g2h3 f8e8 e2h5 e4d3 d1d3 e8e1 c1d2 b8e8 d2c3 g7g6',
    played: 'h5g4', plan: 'e8c8', gameReply: 'c3b3', keep: 'h5f3', stop: 'h5g4', reply: 'g4c8', repair: 'e8e4',
  },
  knight: {
    history: 'e2e4 e7e5 g1f3 d7d6 f1c4 b8c6 b1c3',
    played: 'g8f6', plan: 'f3g5', gameReply: 'f8e7', keep: 'g8f6', stop: 'c8g4', reply: 'd8g5', repair: 'h2h3',
  },
};

export type CounterplayExample = keyof typeof examples;

export function counterplayExample(name: CounterplayExample = 'castle'): Counterplay {
  const { history, ...example } = examples[name];
  const moves = history.split(' ');
  const { fen } = replay(INITIAL_FEN, moves)!;
  return { ...example, startFen: INITIAL_FEN, moves, fen, side: otherSide(turnOf(fen)), ply: moves.length + 2 };
}

export interface CounterplayResult {
  status: 'accepted' | 'rejected' | 'uncertain';
  reason: 'proof' | 'repair' | 'illegal' | 'unavailable' | 'ended' | 'first' | 'already-poor' | 'reply' | 'still-costly' | 'unclear';
  feedback: string;
  /** For this particular opponent move. Other repairs may also work. */
  repair?: string;
  /** A verified legal reply to a costly setup, before the proposed plan. */
  counter?: string;
}

function unclear(): CounterplayResult {
  return { status: 'uncertain', reason: 'unclear', feedback: 'The Engine could not confirm this line. It won’t count against you.' };
}

function reject(reason: CounterplayResult['reason'], feedback: string): CounterplayResult {
  return { status: 'rejected', reason, feedback };
}

export function attempt(card: Counterplay, q: string): { root: Position; first: Position; plan: Position } | CounterplayResult {
  const root = replay(card.startFen, card.moves);
  if (!root || root.fen !== card.fen || otherSide(turnOf(root.fen)) !== card.side || card.ply !== card.moves.length + 2) return unclear();
  if (root.end) return reject('ended', 'The game has already ended.');
  const first = advance(root, q);
  if (!first) return reject('illegal', 'That first move is not legal here.');
  const plan = advance(first, card.plan);
  if (first.end || plan?.end) return reject('ended', 'The game ends before the opponent can reply.');
  if (!plan) return reject('unavailable', 'That move prevents the plan. Try one that still allows it.');
  return { root, first, plan };
}

/** After the opponent move, use the plan's actual notation on this board. */
export function counterplayLine(card: Counterplay, q: string): { opponent: PlayedMove; plan: PlayedMove } | undefined {
  const line = attempt(card, q);
  if ('status' in line) return;
  return { opponent: line.first.moves.at(-1)!, plan: line.plan.moves.at(-1)! };
}

/** Only state the immediate board fact. A capture need not win a piece in the end. */
function describe(fen: string, reply: string, end: Outcome): string {
  if (end?.reason === 'checkmate') return 'That reply gives checkmate.';
  if (end?.reason === 'repetition') return 'That reply brings up the same position for the third time. The game is drawn.';
  if (end?.reason === 'stalemate') return 'That reply draws by stalemate.';
  if (end?.reason === 'insufficient') return 'That reply leaves too little material for checkmate. The game is drawn.';
  if (end?.reason === 'draw') return 'That reply draws by the fifty-move rule.';
  const move = readLine(fen, [reply])[0]!;
  if (move.captured) return `The ${move.role} on ${move.from} takes the ${move.captured} on ${move.capturedAt}.`;
  return 'That reply makes the plan costly.';
}

/** Judge the submitted move and reply, even if neither appears in the stored lines. */
export async function checkCounterplay(
  card: Counterplay, q: string, r: string, source: CounterplaySource, signal?: AbortSignal,
): Promise<CounterplayResult> {
  cancelled(signal);
  const line = attempt(card, q);
  if ('status' in line) return line;
  const { root, first, plan } = line;
  const response = advance(plan, r);
  if (!response) return reject('illegal', 'That reply is not legal here.');
  const result = await assessProof(searches(source, signal), root, first, plan, r);
  if (typeof result !== 'string' && 'counter' in result) {
    return {
      ...reject('first', 'The first move gives up too much. Try a different setup.'),
      counter: result.counter === card.plan ? undefined : result.counter,
    };
  }
  switch (result) {
    case 'unclear': return unclear();
    case 'already-poor': return reject('already-poor', 'The opponent already has a large advantage before the plan.');
    case 'reply': return reject('reply', 'That reply does not clearly punish the plan.');
    case 'inferior': return reject('reply', 'The plan is vulnerable, but that reply gives up too much. Try another reply.');
    case 'finish': return reject('reply', 'The plan is vulnerable. Find a reply that gives checkmate.');
  }
  return { status: 'accepted', reason: 'proof', feedback: describe(plan.fen, r, response.end), repair: result.repair };
}

/** Compare against the best option on the submitted board, regardless of the square or piece chosen. */
export async function checkRepair(
  card: Counterplay, q: string, move: string, source: CounterplaySource, signal?: AbortSignal,
): Promise<CounterplayResult> {
  cancelled(signal);
  const line = attempt(card, q);
  if ('status' in line) return line;
  if (!advance(line.first, move)) return reject('illegal', 'That move is not legal here.');
  const result = await assessRepair(searches(source, signal), line.first, move);
  if (!result) return unclear();
  const { best, accepted } = result;
  if (!accepted) {
    const message = result.grade === 'Inaccuracy'
      ? 'The Engine rates that move an Inaccuracy here. Try another idea.'
      : 'That move still gives up too much. Try another idea.';
    return { ...reject('still-costly', message), repair: best.uci };
  }
  return { status: 'accepted', reason: 'repair', feedback: 'That move works here.', repair: best.uci };
}
