import { afterEach, expect, it, vi } from 'vitest';
import { dayPlayed } from '../src/lib/day-played.ts';

afterEach(() => vi.unstubAllEnvs());

it('is the day where the Player is, not in UTC', () => {
  vi.stubEnv('TZ', 'America/New_York');
  expect(dayPlayed('2026-12-22T02:41:30Z')).toBe('2026-12-21');
  vi.stubEnv('TZ', 'Pacific/Auckland');
  expect(dayPlayed('2026-12-21T20:15:00.000Z')).toBe('2026-12-22');
});

it('keeps the day of a PGN that gives no time', () => {
  vi.stubEnv('TZ', 'America/New_York');
  expect(dayPlayed('2026-12-22T00:00:00Z')).toBe('2026-12-22');
  expect(dayPlayed('2013-01-05')).toBe('2013-01-05');
});
