// The app's own reasons are worked out for White and Black. The Player reads them as one of the two:
// "Black’s rook takes your bishop", as the Coach says it, and not "Black’s rook takes White’s bishop".
import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';

const IRREGULAR: Record<string, string> = { is: 'are', was: 'were', has: 'have' };
/** "loses" as "you" need it: "lose". */
const forYou = (verb: string) => IRREGULAR[verb] ?? (/^(can|went|had|would)$/.test(verb) ? verb : verb.replace(/s$/, ''));

/**
 * A reason of the app with "you" and "your" for the Player's side. Last of all, where the words go on
 * the screen: the code before it still reads them by "White" and "Black". Never for an Opening's note,
 * which is about the Opening and not about the Player.
 */
export function toYou(words: string, side: Side | null | undefined): string {
  if (!side) return words;
  const name = SIDE_NAMES[side];
  return words
    .replaceAll(new RegExp(`\\b${name}[’']s\\b`, 'g'), 'your')
    // One verb may follow another: "White is still worse, but loses no more ground."
    .replace(new RegExp(`\\b${name} is still (\\w+), but loses\\b`), 'you are still $1, but you lose')
    .replace(new RegExp(`\\b(${name} [^.;(]*?) and promotes\\b`), '$1 and promote')
    .replaceAll(new RegExp(`\\b${name} (then |still )?([a-z]+)\\b`, 'g'), (_, adverb: string | undefined, verb: string) => `you ${adverb ?? ''}${forYou(verb)}`)
    .replaceAll(new RegExp(`\\b(so can|from|to|for|against) ${name}\\b`, 'g'), '$1 you')
    // A new sentence, but not the "…" of a Black move's number.
    .replaceAll(/(^|[^.…\d][.!?] |\)\. |[a-h][1-8][+#]?\. )(you)/g, (_, before: string) => `${before}You`);
}
