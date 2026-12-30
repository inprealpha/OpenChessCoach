// The same wrong move again: what a Player hears before the reason, so they know it as one they keep choosing.
import { daysUntil, practiceDay } from '@chess-coach/shared/second-chance';
import type { SecondChance, SecondChanceAnswer } from '@chess-coach/shared/protocol';

/** "yesterday", "on Tuesday" or "on 20 December". The desktop counts the days, and this device names them. */
export const dayBack = (days: number, now: number): string => (days === 1 ? 'yesterday'
  // The weekday a week ago is today's.
  : `on ${new Date(practiceDay(now, -days)).toLocaleDateString('en-GB', days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`);

/** The Player's game that a position is from. One against the Engine is known by its day. */
export const fromGame = ({ opponent, opening, playedHere }: Pick<SecondChance, 'opponent' | 'opening' | 'playedHere'>, now: number): string => {
  const days = playedHere === undefined ? 0 : daysUntil(now, Date.parse(playedHere));
  return `From ${playedHere === undefined ? `your game against ${opponent}` : `the game you played here ${days ? dayBack(days, now) : 'today'}`}${opening ? `, ${opening}` : ''}.`;
};

/**
 * `place`: where the Player played it first, when they did. Only the last day is named: a list of three
 * read like a telling-off. That they found a better move then is worth knowing before they try again;
 * which one stays unsaid.
 */
export function playedBefore({ days, found }: NonNullable<SecondChanceAnswer['before']>, place: string | undefined, now: number): string {
  return `You played this ${place ? `in the ${place} and ` : ''}${dayBack(days, now)}${found ? ', then found a better move' : ' too'}.`;
}

/** What ties a position to the evening it was last here: said once it is over, in place of when it comes back. */
export function lastTime({ days, then, now: today }: NonNullable<NonNullable<SecondChanceAnswer['solution']>['earlier']>, now: number): string {
  const day = dayBack(days, now);
  const Day = day[0]!.toUpperCase() + day.slice(1);
  const found = today === 'found' || today === 'later';
  switch (then) {
    case 'shown': return found ? `${Day} you were shown this one. Now you found it.` : `You were shown this one ${day} too.`;
    case 'seen': return found ? `${Day} you read about this one. Now you found it.` : `You read about this one ${day}.`;
    case 'later': return today === 'found' ? `${Day} you needed more than one try here. Now you found it at once.` : `${Day} you found this one after a wrong try${found ? ' too' : ''}.`;
    case 'found': return today === 'found' ? `You found this one ${day} too.` : `You found this one at once ${day}, but not today.`;
    case 'left': return found ? `${Day} you left this one open. Now you found it.` : `${Day} you left this one open.`;
  }
}

/** What somebody hears who works on leaving nothing to be taken, once a day. In practice: their games are counted on the menu. */
export const leftAgainSays = (times: number): string => `You’ve left something to be taken ${times === 2 ? 'twice' : `${times} times`} in practice this week.`;
