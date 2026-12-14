// The positions and legal lines live in shared. Here we choose where to stop a line
// for the Player, and how to describe the difference without claiming a forced move.
import { playLine, SIDE_NAMES, type BoardPiece, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import { sameMoveDeclined, sameMoveExample, sameMoveRefusal, sameMoveTests, type SameMove, type SameMoveBranch } from '@chess-coach/shared/same-move';

export interface Question {
  /** Index of the move to find in this board's continuation. */
  at: number;
  ask: string;
  hint: string;
  heading: string;
  answer: string;
  highlights?: string[];
}

export interface Trial extends SameMoveBranch {
  inGame?: boolean;
  questions: Question[];
  /** A different reply that leads to the same next question. */
  also?: PlayedMove[];
  /** A way to accept the sacrifice, for comparison once the refusal has been tried. */
  accepted?: PlayedMove[];
}

export interface Round {
  boards: Trial[];
  choices: string[];
  title: string;
  difference: string;
  /** The last shared position to set side by side in replay. */
  compareAt?: number;
  /** One more continuation for replay after the last question. */
  extra?: Trial;
}

export function pieceImage(side: Side, role: BoardPiece['role']): string {
  const piece = role === 'knight' ? 'N' : role[0]!.toUpperCase();
  return `/pieces/${side[0]}${piece}.svg`;
}

export function describe(move: PlayedMove) {
  const m = readLine(move.fenBefore, [move.uci])[0]!;
  const role = m.role[0]!.toUpperCase() + m.role.slice(1);
  const text = m.san.startsWith('O-O') ? (m.san.startsWith('O-O-O') ? 'Castle long' : 'Castle short')
    : m.captured ? `Take on ${m.to}` : `${role} to ${m.to}`;
  return { text, image: pieceImage(m.side, m.role) };
}

function playBoth(pair: SameMove, board: 'actual' | 'alternative'): PlayedMove[] {
  const w = pair.witness;
  if (!w) return pair[board].line;
  const shared = playLine(pair[board].opponent.fenAfter, w.shared);
  return [...shared, ...(w.branch === board ? [w.resource] : w.parallel ?? [])];
}

/** A saved Review may have a verified change of preference but no clear capture
 * to teach. In that case play two actual replies and make no claim about the cause. */
export function gameRound(pair: SameMove): Round {
  const w = pair.witness;
  const boards = (['actual', 'alternative'] as const).map((board): Trial => {
    const line = playBoth(pair, board);
    const resource = w?.branch === board;
    // An immediate difference asks for a reply on each board. With a delayed
    // one, first let the Player find the move that sets up the capture.
    const at = !w || (w.shared.length === 1 && w.parallel?.length) ? 1 : w.shared.length - (resource ? 0 : 1);
    const move = line[at]!;
    const piece = readLine(move.fenBefore, [move.uci])[0]!;
    const ask = resource ? 'Can you find a capture the other board didn’t allow?'
      : !at ? 'Play the move the Engine prefers here.'
      : line[at - 1]!.san.endsWith('+') ? 'How would you answer this check?' : 'How would you continue?';
    const hint = `Look for a move by the ${piece.role} on ${piece.from}.`;
    const heading = resource ? 'A new capture' : 'One possible reply';
    const answer = piece.captured ? `The ${piece.role} from ${piece.from} takes the ${piece.captured} on ${piece.capturedAt}.`
      : `The Engine found this continuation for ${SIDE_NAMES[piece.side]}. Other moves may work too.`;
    return { ...pair[board], line, inGame: board === 'actual', questions: [{ at, ask, hint, heading, answer }] };
  });
  const choices = [pair.answer, pair.played].sort();
  if (!w) {
    return {
      boards, choices, title: 'Two possible replies',
      difference: 'The Engine prefers a different move on each board. These lines show how the other choice could play out. They don’t settle the reason on their own.',
    };
  }
  // Teach the move shared by both lines before asking for the reply available on just one.
  if (w.branch === 'actual') boards.reverse();
  const piece = readLine(w.resource.fenBefore, [w.resource.uci])[0]!;
  const side = SIDE_NAMES[piece.side];
  return {
    boards, choices, title: `Look at ${w.square}`, compareAt: w.shared.length,
    difference: `After ${boards[1]!.opponent.san}, ${side} can capture on ${w.square} with the ${piece.role} from ${piece.from}. After ${boards[0]!.opponent.san}, there’s no legal capture there in this line.`,
  };
}

/** The first pair, two fresh decisions in the opposite order, then the refusal.
 * The last board also accepts Kf1. Keep that king on f1 throughout its continuation. */
export function learnRounds(): Round[] {
  const pair = sameMoveExample();
  const [queen, pawn, push] = sameMoveTests() as [SameMoveBranch, SameMoveBranch, SameMoveBranch];
  const choices = [pair.answer, pair.played];
  const recover: Question = {
    at: 4, ask: 'The king moved away. What can Black take now?',
    hint: 'Which piece did the knight attack as it gave check?',
    heading: 'A piece back',
    answer: 'In this line the bishops are gone and Black picked up two pawns.',
  };
  const first = {
    ...pair.actual, inGame: true, line: playBoth(pair, 'actual'),
    questions: [{
      at: 2, ask: 'White took your bishop. How can you win a piece back?',
      hint: 'Look for a check that attacks another piece too.',
      heading: 'A knight fork',
      answer: 'The knight checks the king and attacks the bishop. That’s a fork.',
      highlights: ['f2', 'g5'],
    }, recover],
  };
  return [
    {
      choices, title: 'Who can take the knight?', compareAt: 3,
      difference: 'After a4, White can’t take back on e4 in this line. After Nbd2, the knight from d2 can take there and end the check.',
      boards: [
        first,
        { ...pair.alternative, questions: [{
          at: 3, ask: 'Take White’s side. Can you save the bishop and get out of check?',
          hint: 'Can you take the piece giving check?',
          heading: 'The fork is over',
          answer: 'The check ends and White still has the bishop on g5.',
        }] },
      ],
    },
    {
      choices, title: 'A different defender', compareAt: 3,
      difference: 'After Qe2 the queen can take on e4. After a3 White still has no capture there in this line.',
      boards: [
        { ...queen, questions: [{
          at: 3, ask: 'How would you answer this check?',
          hint: 'Look along the file of the checking knight.',
          heading: 'The queen steps in',
          answer: 'The queen can take the knight. White keeps the bishop.',
        }] },
        { ...pawn, questions: [recover] },
      ],
    },
    {
      choices: [pair.answer, push.preferred], title: 'What if White declines?', compareAt: 3,
      difference: 'Moving the king attacked the bishop. After b5 the pawn also attacks the knight on c6. After a4 it’s one square short.',
      boards: [{
        ...push, also: sameMoveRefusal(),
        accepted: playLine(push.opponent.fenAfter, [...first.line.map(m => m.uci), 'b5c6']),
        questions: [
          {
            at: 1, ask: 'Black tried the check. How would you reply?',
            hint: 'What if you leave the bishop on the board?',
            heading: 'White declines',
            answer: 'The king now attacks the bishop on f2. What if the bishop retreats?',
            highlights: ['f2'],
          },
          {
            at: 3, ask: 'The bishop got away. What else is within reach?',
            hint: 'Which pawn just gained a square?',
            heading: 'The knight on c6',
            answer: 'The b-pawn takes the knight. Instead of offering the bishop, Black could have moved the knight first with Nb8.',
          },
        ],
      }],
      extra: { ...first, line: sameMoveDeclined(), also: sameMoveDeclined('e1f1'), accepted: first.line, questions: [] },
    },
  ];
}
