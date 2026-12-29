// The same wrong move again: what a Player hears before the reason, so they know it as one they keep choosing.
import { practiceDay } from '@chess-coach/shared/second-chance';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';

/** "yesterday", "on Tuesday" or "on 20 December". The desktop counts the days, and this device names them. */
export const dayBack = (days: number, now: number): string => (days === 1 ? 'yesterday'
  // The weekday a week ago is today's.
  : `on ${new Date(practiceDay(now, -days)).toLocaleDateString('en-GB', days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`);

/**
 * `place`: where the Player played it first, when they did. Only the last day is named: a list of three
 * read like a telling-off. That they found a better move then is worth knowing before they try again;
 * which one stays unsaid.
 */
export function playedBefore({ days, found }: NonNullable<SecondChanceAnswer['before']>, place: string | undefined, now: number): string {
  return `You played this ${place ? `in the ${place} and ` : ''}${dayBack(days, now)}${found ? ', then found a better move' : ' too'}.`;
}

/** What somebody hears who works on leaving nothing to be taken, once a day. In practice: their games are counted on the menu. */
export const leftAgainSays = (times: number): string => `You’ve left something to be taken ${times === 2 ? 'twice' : `${times} times`} in practice this week.`;
