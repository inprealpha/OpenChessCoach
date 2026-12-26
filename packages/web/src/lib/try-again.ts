import type { CoachStatus } from '@chess-coach/shared/protocol';

/**
 * When something can be tried again, on this device's clock: its time zone and its day can both differ
 * from the desktop's. Rounded up to the minute, so it is never too early.
 */
export function tryAgain(until: string, now = new Date()): string {
  const at = new Date(Math.ceil(Date.parse(until) / 60_000) * 60_000);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day = at.toDateString() === now.toDateString() ? ''
    : at.toDateString() === tomorrow.toDateString() ? ' tomorrow'
    : ` on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  return `Try again${day} at ${time}.`;
}

/** Why the Coach can't be used, and from when it can. */
export function coachReason({ reason, until }: CoachStatus): string | undefined {
  return reason && until ? `${reason} ${tryAgain(until)}` : reason;
}
