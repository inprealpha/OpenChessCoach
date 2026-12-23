// After the day's second chances the main menu offers a game, unless the Player has played today:
// their games are where new second chances come from (ADR 0016).
import type { GameSummary, SecondChances } from '@chess-coach/shared/protocol';
import { NEW_PER_DAY, practiceDay } from '@chess-coach/shared/second-chance';
import type { Saved } from './game-slot.ts';

const pad = (n: number) => String(n).padStart(2, '0');

/** About ten minutes of second chances: a Player who has more than that waiting is offered a game too. */
const ENOUGH = 8;

/** Whether the Player has done the day's positions, or enough of them, and played no game: neither their newest one nor the last Engine Game on this device. */
export function offersGame(
  { chance, newToday, today: { tried } }: Pick<SecondChances, 'chance' | 'newToday' | 'today'>,
  newest: Pick<GameSummary, 'date' | 'source'> | undefined,
  here: Pick<Saved, 'moves' | 'startedAt' | 'playedAt'> | undefined,
  now = Date.now(),
): boolean {
  if (!tried || (chance && newToday < NEW_PER_DAY && tried < ENOUGH)) return false;
  const start = practiceDay(now);
  const since = (at: string | null | undefined) => {
    if (!at) return false;
    // From a PGN that gives only the day, which the desktop keeps as its midnight.
    if (/T00:00:00Z$/.test(at)) {
      const day = new Date(start);
      return at.slice(0, 10) >= `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    }
    return Date.parse(at) >= start;
  };
  return !(newest && newest.source !== 'sample' && since(newest.date)) && !(here?.moves.length && since(here.playedAt ?? here.startedAt));
}
