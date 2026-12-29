const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The day a game was played where the Player is, as "2026-12-21": an evening game in New York has
 * tomorrow's date in UTC. A PGN that gives only the day is kept as that day's midnight in UTC, and
 * stays on it.
 */
export function dayPlayed(at: string): string {
  if (/^\d{4}-\d\d-\d\d(T00:00:00(\.000)?Z)?$/.test(at)) return at.slice(0, 10);
  const day = new Date(at);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The same day as people write it, "21 Dec 2026": how every screen names the day of a game. */
export function dayInWords(at: string): string {
  return new Date(`${dayPlayed(at)}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
