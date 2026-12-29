// Three moves to judge, and one of them the Player was wrong about on an earlier day: what they hear of that, and what they are asked.
import type { SecondChance } from '@chess-coach/shared/protocol';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { dayBack } from './played-before.ts';

export interface Misjudged {
  uci: string;
  /** "You took a3 for fine on Thursday too." or, where they have all three right now, "On Thursday you took a3 for fine." */
  says: string;
  /** Only where it went wrong again. */
  asks?: string;
}

/** One move, however many went wrong again: a list read like a telling-off (played-before.ts). */
export function misjudgedAgain({ three = [], misjudged = [] }: Pick<SecondChance, 'three' | 'misjudged'>, marked: readonly string[], now: number): Misjudged | undefined {
  const wrong = three.filter((m) => losesSomething(m) !== marked.includes(m.move.uci));
  const before = (of: typeof three) => of.find((m) => misjudged.some((b) => b.uci === m.move.uci));
  const again = before(wrong);
  const about = again ?? (wrong.length ? undefined : before(three));
  if (!about) return undefined;
  const { uci, san } = about.move;
  const day = dayBack(misjudged.find((b) => b.uci === uci)!.days, now);
  const did = losesSomething(about) ? `took ${san} for fine` : `marked ${san}`;
  if (!again) return { uci, says: `${day[0]!.toUpperCase()}${day.slice(1)} you ${did}.` };
  return { uci, says: `You ${did} ${day} too.`, asks: losesSomething(about) ? 'What makes it look safe?' : 'What worried you about it?' };
}
