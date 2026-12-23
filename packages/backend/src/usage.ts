// Sends how a day went, in numbers, to the people who make the app, for a Player who said yes
// (ADR 0029). Nothing is sent before that, and nothing at all while the app has no address to send to.
import { randomUUID } from 'node:crypto';
import type { CoachSelection } from '@chess-coach/shared/protocol';
import { practiceDay } from '@chess-coach/shared/second-chance';
import { COUNT_NAMES, dayLines, isScreen, systemOf, type CountName, type DayOfUse, type Screen, type UsageSharing } from '@chess-coach/shared/usage';
import type { Clock } from './clock.ts';
import { countsBetween } from './counts.ts';
import { all, getMeta, setMeta, type Db } from './db.ts';
import { phoneStatus } from './phone.ts';
import { getProfile } from './profile.ts';

/** The owner's own service (scripts/usage-service). Empty: no Player is asked and nothing is sent. */
const USAGE_ADDRESS = '';

/** Someone who tries the app for ten minutes and gives up tells the most, so a day is sent as it goes. */
const EVERY_MS = 2 * 60_000;
/** After a send that failed, the wait doubles up to this. */
const LONGEST_WAIT_MS = 60 * 60_000;
/** Days further back are left out: a desktop that was off for months has nothing new to say. */
const DAYS_BACK = 27;

/** The meta key: the Player's answer, as JSON. */
const KEY = 'usage';

interface Answer {
  share: boolean;
  /** There while the service may hold something: after a no, until it has deleted it. */
  id?: string;
  /** The first day sent: the one the Player agreed on. */
  since?: string;
  /** The last day that arrived. */
  sent?: string;
}

export function usageAddress(env: NodeJS.ProcessEnv = process.env): string {
  return env.CHESS_COACH_USAGE_URL ?? USAGE_ADDRESS;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** The Player's date at a day's start, which is 4 in the morning. */
const dateOf = (start: number) => {
  const d = new Date(start);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Adds one to a day's count of something that no table of its own shows: `screen:menu`, `failed:coach.ask`. */
export function countToday(db: Db, clock: Clock, name: `screen:${Screen}` | `failed:${string}`): void {
  const now = clock.now();
  db.prepare(
    `INSERT INTO day_counts (day, name, times, last_at) VALUES (?, ?, 1, ?)
     ON CONFLICT(day, name) DO UPDATE SET times = times + 1, last_at = excluded.last_at`,
  ).run(dateOf(practiceDay(now.getTime())), name, now.toISOString());
}

export class Usage {
  readonly #db: Db;
  readonly #clock: Clock;
  readonly #fetch: typeof fetch;
  readonly #address: string;
  readonly #version: string;
  readonly #coach: () => CoachSelection;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #sending = Promise.resolve(true);
  #stop = new AbortController();
  /** The last day that arrived, as it was sent. */
  #arrived = '';

  constructor(options: { db: Db; clock: Clock; fetch: typeof fetch; address: string; version: string; coach: () => CoachSelection }) {
    this.#db = options.db;
    this.#clock = options.clock;
    this.#fetch = options.fetch;
    this.#address = options.address;
    this.#version = options.version;
    this.#coach = options.coach;
  }

  #answer(): Answer | undefined {
    const saved = getMeta(this.#db, KEY);
    return saved === undefined ? undefined : (JSON.parse(saved) as Answer);
  }

  #save(answer: Answer): void {
    setMeta(this.#db, KEY, JSON.stringify(answer));
  }

  #today(): number {
    return practiceDay(this.#clock.now().getTime());
  }

  day(start: number, id: string): DayOfUse {
    const day = dateOf(start);
    const { days: _, ...counts } = countsBetween(this.#db, new Date(start).toISOString(), new Date(practiceDay(start, 1)).toISOString());
    const rows = all<{ name: string; times: number }>(this.#db, 'SELECT name, times FROM day_counts WHERE day = ? ORDER BY last_at, name', day);
    const named = (kind: string) => rows.filter((r) => r.name.startsWith(kind)).map((r) => [r.name.slice(kind.length), r.times] as const);
    const screens = named('screen:').filter(([name]) => isScreen(name));
    return {
      id, day, app: this.#version, system: systemOf(process.platform),
      coach: this.#coach(),
      linked: Boolean(getProfile(this.#db).ratingSource),
      phone: phoneStatus(this.#db, this.#clock).paired,
      counts, screens: Object.fromEntries(screens),
      last: (screens.at(-1)?.[0] as Screen | undefined) ?? null,
      failed: Object.fromEntries(named('failed:')),
    };
  }

  sharing(): UsageSharing {
    const answer = this.#answer();
    return {
      available: this.#address !== '',
      share: answer?.share ?? null,
      today: dayLines(this.day(this.#today(), answer?.id ?? 'made when you say yes')),
    };
  }

  share(yes: boolean): UsageSharing {
    const { share, id, since } = this.#answer() ?? {};
    // Yes again before the service has deleted anything: the same number goes on.
    if (yes && !share) this.#save({ share: true, id: id ?? randomUUID(), since: since ?? dateOf(this.#today()) });
    else if (!yes) this.#save({ share: false, ...(id ? { id, since } : {}) });
    this.#arrived = '';
    this.#next(0);
    return this.sharing();
  }

  start(): void {
    this.#next(EVERY_MS / 4);
  }

  #next(wait: number, failed = 0): void {
    clearTimeout(this.#timer);
    if (!this.#address || this.#stop.signal.aborted) return;
    this.#timer = setTimeout(() => {
      void this.send().then((ok) => {
        const failures = ok ? 0 : failed + 1;
        this.#next(Math.min(EVERY_MS * 2 ** failures, LONGEST_WAIT_MS), failures);
      });
    }, wait);
    this.#timer.unref();
  }

  async close(): Promise<void> {
    this.#stop.abort();
    clearTimeout(this.#timer);
    await this.#sending;
  }

  /** Sends what has changed since the last time. False when the service couldn't be reached. */
  send(): Promise<boolean> {
    // One at a time: an answer changed meanwhile is seen by the next.
    this.#sending = this.#sending.then(() => this.#send()).catch(() => false);
    return this.#sending;
  }

  async #send(): Promise<boolean> {
    const answer = this.#answer();
    if (!this.#address || !answer?.id) return true;
    const { id } = answer;
    if (!answer.share) {
      if (!(await this.#post({ forget: id }))) return false;
      const now = this.#answer();
      // Not when the Player said yes again meanwhile.
      if (now && !now.share) this.#save({ share: false });
      return true;
    }
    const today = this.#today();
    const from = [answer.sent ?? answer.since ?? '', dateOf(practiceDay(today, -DAYS_BACK))].sort().at(-1)!;
    for (let back = DAYS_BACK; back >= 0; back--) {
      const start = practiceDay(today, -back);
      if (dateOf(start) < from) continue;
      const day = this.day(start, id);
      const body = JSON.stringify(day);
      const used = COUNT_NAMES.some((n: CountName) => day.counts[n]) || day.last !== null;
      if (!used || body === this.#arrived) continue;
      if (!(await this.#post(day))) return false;
      this.#arrived = body;
      const now = this.#answer();
      // The Player stopped while it was on its way: the next send asks for it to be deleted.
      if (!now?.share || now.id !== id) return false;
      this.#save({ ...now, sent: day.day });
    }
    return true;
  }

  async #post(body: DayOfUse | { forget: string }): Promise<boolean> {
    const res = await this.#fetch(this.#address, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([this.#stop.signal, AbortSignal.timeout(10_000)]),
    });
    await res.body?.cancel();
    return res.ok;
  }
}
