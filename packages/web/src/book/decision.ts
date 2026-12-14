// A turn starts one move before the usual puzzle. The player must make the
// danger possible, demonstrate it and then choose a way around it.
import { moveLabel, otherSide, playLine, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import {
  attempt, checkCounterplay, checkRepair, type Counterplay, type CounterplayExample, type CounterplayResult, type CounterplaySession,
} from '@chess-coach/shared/counterplay';
import { counterplayFeedback, type CounterplayFeedback } from '@chess-coach/shared/counterplay-feedback';

export const examples: ReadonlyArray<{ name: CounterplayExample; title: string }> = [
  { name: 'castle', title: 'Castling' },
  { name: 'guard', title: 'The a-pawn' },
  { name: 'bishop', title: 'A rook check' },
  { name: 'knight', title: 'The knight' },
];

interface Line { first: PlayedMove; plan: PlayedMove }
interface Proof extends Line { reply: PlayedMove; caption: string; suggestion?: string }
export type Step =
  | { stage: 'setup' }
  | (Line & { stage: 'reply' })
  | (Proof & { stage: 'proof' | 'repair' })
  | (Proof & { stage: 'compare'; change: PlayedMove; fact?: CounterplayFeedback });

export interface Retry {
  move: PlayedMove;
  status: 'rejected' | 'uncertain';
  message: string;
  counter?: PlayedMove;
}

/** On a direct visit, return just before the original plan. */
export function reviewLink(gameId: number, from?: string, card?: Counterplay): string {
  const at = from && /^\d+$/.test(from) ? Number(from) : card ? card.ply - 1 : undefined;
  return '#/review/' + gameId + (at === undefined ? '' : '?at=' + at);
}

export function name(move: PlayedMove): string {
  return moveLabel(move.fenBefore, move.san);
}

function retry(move: PlayedMove, result: CounterplayResult, first?: PlayedMove): Retry {
  return {
    move,
    status: result.status === 'rejected' ? 'rejected' : 'uncertain',
    message: result.feedback,
    counter: first && result.counter ? playUci(first.fenAfter, result.counter) ?? undefined : undefined,
  };
}

export async function submit(
  card: Counterplay, step: Step, uci: string, session: CounterplaySession, signal: AbortSignal,
): Promise<Step | Retry> {
  switch (step.stage) {
    case 'setup': {
      const line = attempt(card, uci);
      if ('status' in line) {
        const move = playUci(card.fen, uci);
        return move ? retry(move, line) : step;
      }
      return { stage: 'reply', first: line.first.moves.at(-1)!, plan: line.plan.moves.at(-1)! };
    }
    case 'reply': {
      const reply = playUci(step.plan.fenAfter, uci);
      if (!reply) return step;
      const result = await checkCounterplay(card, step.first.uci, uci, session, signal);
      if (result.status !== 'accepted') return retry(reply, result, step.first);
      return { ...step, stage: 'proof', reply, caption: result.feedback, suggestion: result.repair };
    }
    case 'repair': {
      const change = playUci(step.first.fenAfter, uci);
      if (!change) return step;
      const first = step.first.uci;
      const result = await checkRepair(card, first, uci, session, signal);
      if (result.status !== 'accepted') return retry(change, result);
      return { ...step, stage: 'compare', change, fact: counterplayFeedback(card, first, step.reply.uci, uci) };
    }
    default: return step;
  }
}

/** A different first move makes both the authored reply and repair obsolete. */
export function suggestion(card: Counterplay, step: Step): string | undefined {
  if (step.stage === 'setup') return card.stop;
  if (step.stage === 'reply' && step.first.uci === card.stop) return card.reply;
  if (step.stage === 'repair') return step.suggestion;
}

/** An inspected branch never changes the player's proof or the scored board. */
export type View = 'plan' | 'reply' | 'change' | 'follow' | 'answer';
// Keep just the latest trip to Explore, in this tab. A different history
// entry, a different decision or a reload starts a new exercise.
type Bookmark = {
  key: string; card: string; step: Step; view: View; failed?: Retry;
  expanded: boolean; shown: boolean; hint: boolean; flipped: boolean;
};
let bookmark: Bookmark | undefined;
export function rememberDecision(value: Bookmark): void {
  bookmark = value;
}
export function takeDecision(key: string | undefined, card: Counterplay): Bookmark | undefined {
  const saved = bookmark;
  bookmark = undefined;
  if (saved && saved.key === key && saved.card === JSON.stringify(card)) return saved;
}

export function diagram(step: Step, view: View): { after?: PlayedMove; mark?: string } {
  switch (step.stage) {
    case 'setup': return {};
    case 'reply': return { after: step.plan };
    case 'proof': return { after: step.reply };
    case 'repair': return { after: step.first };
    case 'compare': {
      if (view === 'plan') return { after: step.plan, mark: step.fact?.planSquare };
      if (view === 'reply') return { after: step.reply };
      if ((view === 'follow' || view === 'answer') && step.fact) {
        const line = playLine(step.change.fenAfter, step.fact.continuation);
        const after = view === 'follow' ? line[0] : line[1];
        if (after) return { after };
      }
      return { after: step.change, mark: step.fact?.repairSquare };
    }
  }
}

export function wording(card: Counterplay, step: Step, view: View) {
  const who = SIDE_NAMES[card.side];
  const them = SIDE_NAMES[otherSide(card.side)];
  const [played, original] = playLine(card.fen, [card.played, card.plan]);
  const same = card.played === card.stop;
  // The historical move can be the *answer*. Withhold both that and the reply
  // until the proof. Use the actual SAN on the submitted board from then on.
  const plan = step.stage === 'setup' ? original!.san : step.plan.san;
  const castle = plan === 'O-O';
  const topic = castle ? 'castle' : 'play ' + plan;
  switch (step.stage) {
    case 'setup': return {
      title: who + ' wants to ' + topic + '.',
      question: 'What can ' + them + ' play to make ' + (castle ? 'castling' : plan) + ' a mistake?',
      detail: (same ? '' : 'In the game, ' + them + ' played ' + played!.san + '. ') +
        `Leave ${plan} legal. The board plays it for ${who}. Then find ${them}’s reply.`,
    };
    case 'reply': return {
      title: who + (castle ? ' castled.' : ' played ' + plan + '.'),
      question: 'How can ' + them + ' take advantage?',
      detail: 'You played ' + name(step.first) + '. After ' + name(step.plan) + ', play ' + them +
        ' again. Show what the plan allows. If it still works, undo your first move.',
    };
    case 'proof': return {
      title: name(step.reply) + ' works.',
      question: step.caption,
      detail: 'That is one way to punish ' + plan + '. Go back to the position just after ' +
        name(step.first) + ' and play the other side. The original game stays as it was.',
    };
    case 'repair': return {
      title: 'Now play ' + who + '.',
      question: 'After ' + name(step.first) + ', what would you play instead?',
      detail: 'This is the same position before ' + name(step.plan) + '. Find a move for ' + who +
        ' that avoids the cost of ' + name(step.reply) + '. More than one move can work.',
    };
    case 'compare': {
      const before = view === 'plan' || view === 'reply';
      return {
        title: before ? 'The original plan.' : name(step.change) + ' works.',
        question: before ? step.caption : step.fact?.caption ?? 'Compare ' + plan + ' with ' + step.change.san + ' on the board.',
        detail: 'Both lines begin with ' + name(step.first) + '. ' + (before
          ? name(step.plan) + ' lets ' + them + ' play ' + step.reply.san + '.'
          : 'The Engine accepts ' + step.change.san + ' as an alternative.') +
          (step.fact && (view === 'plan' || view === 'change') ? ' Compare the marked piece after each plan.' : ' Step between the moves and look at what each side can do next.'),
      };
    }
  }
}
