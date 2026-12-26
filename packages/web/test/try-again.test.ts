// When the Coach can be asked again, on the clock of the device that shows it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coachReason, tryAgain } from '../src/lib/try-again.ts';

/** A device in `zone`, where it is `now`, says when `until` is. */
const on = (zone: string, now: string, until: string) => {
  vi.stubEnv('TZ', zone);
  return tryAgain(until, new Date(now)).replace(/\u202f/g, ' ');
};

describe('when to try again', () => {
  beforeEach(() => {
    const time = Date.prototype.toLocaleTimeString;
    vi.spyOn(Date.prototype, 'toLocaleTimeString').mockImplementation(function (this: Date, _, options) { return time.call(this, 'en-GB', options); });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it('is in the device’s own time, with the day when it isn’t today', () => {
    const until = '2026-12-27T01:00:00Z';
    expect(on('UTC', '2026-12-26T16:00:00Z', until)).toBe('Try again tomorrow at 1:00.');
    expect(on('America/Toronto', '2026-12-26T16:00:00Z', until)).toBe('Try again at 20:00.');
    expect(on('UTC', '2026-12-24T16:00:00Z', until)).toBe('Try again on 27 December at 1:00.');
    expect(on('UTC', '2026-12-31T16:00:00Z', '2027-01-01T01:00:00Z')).toBe('Try again tomorrow at 1:00.');
  });

  it('is never before the limit ends', () => {
    expect(on('UTC', '2026-12-26T16:00:00Z', '2026-12-26T18:00:01Z')).toBe('Try again at 18:01.');
    expect(on('UTC', '2026-12-26T16:00:00Z', '2026-12-26T23:59:30Z')).toBe('Try again tomorrow at 0:00.');
  });

  it('follows the reason, and is left out where nobody knows it', () => {
    vi.stubEnv('TZ', 'UTC');
    const at = new Date();
    at.setUTCHours(12, 0, 0, 0);
    expect(coachReason({ state: 'limit-reached', reason: 'Used up.', until: at.toISOString() })).toBe('Used up. Try again at 12:00.');
    expect(coachReason({ state: 'unavailable', reason: 'Not installed.' })).toBe('Not installed.');
  });
});
