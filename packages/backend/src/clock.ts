// Time comes from a Clock so tests and verify mode can use a fake one.
export interface Clock {
  now(): Date;
  /** Verification can advance the clock without waiting for a real timer. */
  onChange?(updated: () => void): () => void;
}

export const systemClock: Clock = { now: () => new Date() };

export class FakeClock implements Clock {
  private current: number;
  private readonly listeners = new Set<() => void>();
  constructor(start: Date | string = '2026-01-01T12:00:00.000Z') {
    this.current = new Date(start).getTime();
  }
  now(): Date {
    return new Date(this.current);
  }
  set(to: Date | string): void {
    this.current = new Date(to).getTime();
    for (const listener of this.listeners) listener();
  }
  advance(ms: number): void {
    this.current += ms;
    for (const listener of this.listeners) listener();
  }
  onChange(updated: () => void): () => void {
    this.listeners.add(updated);
    return () => this.listeners.delete(updated);
  }
}

export function iso(clock: Clock): string {
  return clock.now().toISOString();
}

/** What a device sends within this time of making it was made now: its clock and the way here say no more. */
const JUST_NOW = 60_000;

/**
 * When something was made on a device, on the desktop's clock. The device says both times on its own
 * clock, which may be wrong: only how long ago it was counts. Never later than now.
 */
export function madeAt(clock: Clock, made: number, sent: number): Date {
  const ago = sent - made;
  return new Date(Math.max(0, clock.now().getTime() - (ago > JUST_NOW ? ago : 0)));
}
