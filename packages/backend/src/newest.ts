// Whether a newer version is out, for one line on the main menu. The desktop asks GitHub once a day,
// and the request says nothing about the Player. It never updates by itself.
import type { NewerVersion } from '@chess-coach/shared/protocol';
import type { Clock } from './clock.ts';
import { getMeta, setMeta, type Db } from './db.ts';

/** GitHub answers with the address of the latest release, which ends in its version. */
export const LATEST_RELEASE = 'https://github.com/inprealpha/OpenChessCoach/releases/latest';

/** The lines of INSTALL.md, which install and update alike. The release check runs them on all three systems. */
const LINES = {
  shell: 'curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh',
  powershell: 'powershell -ExecutionPolicy Bypass -c "irm https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.ps1 | iex"',
};

export function updateLine(platform: string = process.platform): Omit<NewerVersion, 'version'> {
  return platform === 'win32' ? { line: LINES.powershell, where: 'PowerShell' } : { line: LINES.shell, where: 'Terminal' };
}

const DAY_MS = 86_400_000;
/** How often to see whether a day has passed: a laptop sleeps through longer waits. */
const LOOK_EVERY_MS = 60 * 60_000;

/** The meta key: when GitHub last answered, and the version it named, as JSON. */
const KEY = 'newest';

/** "1.0.0-beta.2" as [1, 0, 0, 'beta', 2]. A version without such an end comes after all of its betas. */
function parts(version: string): (string | number)[] | undefined {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)\.(\d+))?$/.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? '~', Number(m[5] ?? 0)] : undefined;
}

/** False also for something that isn't a version. */
export function isNewer(version: string, than: string): boolean {
  const a = parts(version);
  const b = parts(than);
  const i = a && b ? a.findIndex((part, at) => part !== b[at]) : -1;
  return i >= 0 && a![i]! > b![i]!;
}

export class NewestVersion {
  readonly #options: { db: Db; clock: Clock; fetch: typeof fetch; address: string; version: string; onNewer: (newer: NewerVersion) => void };
  readonly #stop = new AbortController();
  #timer: ReturnType<typeof setInterval> | undefined;
  #looking = Promise.resolve();

  /** Without an address it never asks. */
  constructor(options: { db: Db; clock: Clock; fetch: typeof fetch; address: string; version: string; onNewer: (newer: NewerVersion) => void }) {
    this.#options = options;
  }

  #known(): { asked?: number; version?: string } {
    return JSON.parse(getMeta(this.#options.db, KEY) ?? '{}') as { asked?: number; version?: string };
  }

  newer(): NewerVersion | undefined {
    const { version } = this.#known();
    return version && isNewer(version, this.#options.version) ? { version, ...updateLine() } : undefined;
  }

  start(): void {
    if (!this.#options.address) return;
    void this.look();
    this.#timer = setInterval(() => void this.look(), LOOK_EVERY_MS);
    this.#timer.unref();
  }

  async close(): Promise<void> {
    clearInterval(this.#timer);
    this.#stop.abort();
    await this.#looking;
  }

  /** Asks unless GitHub has answered within a day. Nothing depends on it, so a failure is no news: the next hour tries again. */
  look(): Promise<void> {
    return (this.#looking = this.#looking.then(() => this.#look()).catch(() => undefined));
  }

  async #look(): Promise<void> {
    const { db, clock, address, fetch } = this.#options;
    const now = clock.now().getTime();
    const { asked, version } = this.#known();
    if (this.#stop.signal.aborted || (asked !== undefined && asked <= now && now - asked < DAY_MS)) return;
    const res = await fetch(address, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.any([this.#stop.signal, AbortSignal.timeout(10_000)]) });
    const named = /\/releases\/tag\/v([^/]+)$/.exec(res.headers.get('location') ?? '')?.[1];
    setMeta(db, KEY, JSON.stringify({ asked: now, version: named && parts(named) ? named : version }));
    const newer = this.newer();
    if (newer) this.#options.onNewer(newer);
  }
}
