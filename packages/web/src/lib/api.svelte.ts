// The connection to the desktop: pairing over HTTP, then the one protocol over a WebSocket.
import type { CheckedLine } from '@chess-coach/shared/coach/engine-tool';
import type { ShownBoard } from '@chess-coach/shared/coach/types';
import {
  CLOSE_UNAUTHORISED,
  PROTOCOL_VERSION,
  type CoachProviderInfo,
  type CoachStatus,
  type ErrorCode,
  type NewerVersion,
  type PhoneStatus,
  type PlayerProfile,
  type RequestBody,
  type RequestType,
  type ResponseBody,
  type ServerMessage,
  type TunnelState,
} from '@chess-coach/shared/protocol';
import { download, STALLED_MS } from './engine/engine-files.ts';
import { clearToken, loadToken, openKeptReviews, saveToken, store } from './storage.ts';
import { thisDeviceName } from './this-device.ts';
import { tryAgain } from './try-again.ts';

export type ConnectionState = 'starting' | 'online' | 'offline' | 'unpaired';

export interface EngineConfig {
  depth: number;
  multiPv: number;
  singleThread: boolean;
}

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';
  constructor(code: ErrorCode | 'offline', message: string) {
    super(message);
    this.code = code;
  }
}

interface Pending {
  resolve: (data: unknown) => void;
  reject: (err: ApiError) => void;
  onDelta?: (text: string, status?: string, checked?: CheckedLine[], board?: ShownBoard) => void;
  onProgress?: (done: number, total: number) => void;
  /** Asks it again over the next connection, where asking twice does no harm. */
  again?: () => void;
}

/**
 * What only asks, so a question that a lost connection cut off is asked again when that is back. A phone locked
 * during a Coach's answer used to say on return that the desktop can't be reached, though it could.
 * What saves something isn't here: it may have been saved before the connection went.
 */
const ONLY_ASKS: ReadonlySet<RequestType> = new Set<RequestType>([
  'chances.next', 'coach.ask', 'coach.models', 'coach.remembered', 'engine.analyse', 'engine.grade', 'engine.threat', 'games.get', 'games.list', 'lessons.progress', 'opponent.info', 'opponent.move',
  'pairing.info', 'play.looking', 'play.openings', 'play.picture', 'play.rating', 'play.somebody', 'play.work', 'play.workAt', 'play.workIn', 'profile.get', 'puzzles.progress',
  'review.get', 'review.points', 'settings.get', 'tempting.status', 'usage.get',
]);

/** The desktop wasn't there to ask, which says nothing about what was asked: it is asked again once it is back. */
export const isOffline = (err: unknown): boolean => err instanceof ApiError && err.code === 'offline';

const OFFLINE_REASON = 'Your desktop can’t be reached, so the Coach is unavailable. You can still use what’s loaded on this device.';

/** How long the connection may stay quiet before the app checks that the desktop is still there. */
const QUIET_MS = 10_000;
/** How long the desktop has to answer that check before the connection counts as lost. */
const ANSWER_MS = 5_000;
/** Changes within this time are read once. */
const CHANGES_MS = 1_000;
/** How long a reconnect waits for the desktop before trying again later. */
const CONNECT_MS = 10_000;
/**
 * How long a lost connection counts as still there. A phone drops it whenever it is locked, and has it back within a
 * moment of being picked up: every screen used to turn into its offline self in between, and back again.
 */
const GRACE_MS = 3_000;
/** How soon it tries again meanwhile. */
const GRACE_RETRY_MS = 300;
/**
 * With what this device keeps, it goes on sooner. A Wi-Fi that has just woken can take a second: sooner still, the note
 * that the desktop is gone came and went, and the menu led with a Lesson instead of a position.
 */
const ALONE_MS = 1_500;
/** After this long without an answer, an app that has just opened goes on without the desktop. */
const SILENT_MS = 3_000;

class Api {
  state = $state<ConnectionState>('starting');
  coach = $state<CoachStatus>({ state: 'unavailable', reason: 'Connecting to your desktop…' });
  coachProviders = $state<CoachProviderInfo[] | null>(null);
  /** The app runs without a terminal on the desktop, so Settings can stop it. */
  canStop = $state(false);
  /** The desktop's version and system, as it said them last. */
  about = $state('OpenChessCoach');
  newer = $state<NewerVersion | null>(null);
  verify = $state(false);
  tunnel = $state<TunnelState | null>(null);
  /** Who plays, as the desktop said on connecting. Screens read lib/profile.svelte.ts, which keeps up with changes. */
  who: PlayerProfile | null = null;
  engine = $state<EngineConfig>({ depth: 16, multiPv: 5, singleThread: false });
  pairError = $state<string | null>(null);
  updateRequired = $state(false);
  /** Increments every time the connection comes back, so screens can resync. */
  reconnects = $state(0);
  /** Increments then, and when the Player did something on any device: a screen left open reads again what it shows. */
  changes = $state(0);
  /** Increments every time pairing is reset, so a screen showing the QR code shows the new one and asks for the phone again. */
  pairingResets = $state(0);
  /** Hears whether a phone is paired each time a device pairs, so a screen showing the QR code says when the phone has paired. */
  onDevicePaired: ((phone: PhoneStatus) => void) | null = null;

  /** Hears that the Player's second chances changed on the desktop (kept-chances.svelte.ts). */
  onChances: (() => void) | null = null;
  /** The Engine looked through more games, so answers about the Player's own play may have changed. */
  playerPicture = $state(0);

  private token: string | null = null;
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private nextId = 1;
  private retryMs = 500;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private changed: ReturnType<typeof setTimeout> | undefined;
  /** While a lost connection still counts as there: settled once it is back, or known to be gone. */
  private returning: { settled: Promise<void>; settle: () => void } | null = null;
  private grace: ReturnType<typeof setTimeout> | undefined;
  private connecting: string | null = null;
  /** The desktop has answered since the app was opened. */
  private answered = false;
  private onlineWaiters: (() => void)[] = [];
  /** When the desktop last sent anything, and when the app last checked on it without an answer yet. */
  private heard = 0;
  private checkSent: number | null = null;
  private watchdog: ReturnType<typeof setInterval> | undefined;

  get coachReady(): boolean {
    return this.state === 'online' && this.coach.state === 'ready';
  }

  async init(): Promise<void> {
    const config = this.loadConfig();
    // A pairing link opened in a tab that is already showing the app arrives as a hash change.
    window.addEventListener('hashchange', () => {
      const code = takePairCode();
      if (code && this.state === 'unpaired') void this.pair(code);
    });
    // Back on screen (a phone unlocked) or back on a network: don't wait for the next retry.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.wake();
    });
    window.addEventListener('online', () => this.wake());
    const pairCode = takePairCode();
    // The desktop opens the pairing link on every launch. Reuse this
    // browser's session while it works. Only a new pairing clears practice.
    this.token = await loadToken();
    if (this.token) {
      // A sleeping desktop can leave both configuration and the session
      // check hanging. Give them a single grace period before local play.
      const alone = () => { if (this.state === 'starting' && this.token) this.showOffline(); };
      // One that has answered is there, though a busy one takes longer to be ready.
      setTimeout(() => (this.answered ? setTimeout(alone, SILENT_MS - ALONE_MS) : alone()), ALONE_MS);
      await config;
      return this.connect(pairCode);
    }
    await config;
    if (pairCode && await this.pair(pairCode)) return this.connect();
    this.state = 'unpaired';
  }

  /** Has the desktop look again for the Coaches installed and signed in on it. */
  async findCoaches(): Promise<CoachProviderInfo[]> {
    return (this.coachProviders = await this.request('coach.find', {}));
  }

  async pair(code: string): Promise<boolean> {
    this.pairError = null;
    const prior = this.token;
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, deviceName: thisDeviceName }),
      });
      const body = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !body.token) {
        this.pairError = body.error ?? 'Pairing failed.';
        return false;
      }
      if (this.token !== prior || !await saveToken(body.token, prior)) {
        this.pairError = 'The pairing changed in another tab. Reload to continue.';
        return false;
      }
      this.token = body.token;
      if (this.state !== 'starting') await this.connect();
      return true;
    } catch {
      this.pairError = 'Your desktop can’t be reached. Check that OpenChessCoach is running on it and that this device is online. At home, use the same Wi-Fi.';
      return false;
    }
  }

  private async loadConfig(): Promise<void> {
    const cached = await store.get<{ verify: boolean; engine: EngineConfig }>('config');
    if (cached) {
      this.verify = cached.verify;
      this.engine = cached.engine;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cached ? 600 : CONNECT_MS);
    try {
      const res = await fetch('/api/config', { cache: 'no-store', signal: controller.signal });
      this.answered ||= res.ok;
      if (res.ok) {
        const config = (await res.json()) as { verify: boolean; engine: EngineConfig };
        this.verify = config.verify;
        this.engine = config.engine;
        await store.set('config', config);
        return;
      }
    } catch {
      // The device can keep using its last known configuration.
    } finally {
      clearTimeout(timer);
    }
  }

  private async connect(launchCode: string | null = null): Promise<void> {
    // wake() may call in while a retry is already on its way.
    const token = this.token;
    if (!token || this.connecting === token || this.ws || this.updateRequired) return;
    clearTimeout(this.retryTimer);
    let res: Response;
    this.connecting = token;
    // A sleeping desktop may never answer at all. (Not AbortSignal.timeout: Safari has it only from 16.)
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), CONNECT_MS);
    // What this device can do by itself doesn't wait for that. A late answer still counts.
    const alone = setTimeout(() => { if (this.state === 'starting' && token === this.token) this.showOffline(); }, SILENT_MS);
    try {
      res = await fetch('/api/session', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', signal: abort.signal });
      this.answered ||= res.ok;
    } catch {
      if (token === this.token) this.goOffline();
      return;
    } finally {
      clearTimeout(timer);
      clearTimeout(alone);
      if (this.connecting === token) this.connecting = null;
    }
    // A response for an earlier pairing says nothing about this tab's new one.
    if (token !== this.token) return;
    if (res.status === 401) {
      // Only use the link after an explicit refusal, never on a timeout.
      // Consume the code at most once. Retries hold only the device token.
      if (launchCode && await this.pair(launchCode)) return this.connect();
      if (token === this.token) await this.unpair();
      return;
    }
    if (!res.ok) {
      this.goOffline();
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(token)}`);
    this.ws = ws;
    const handshake = setTimeout(() => {
      this.lost(ws);
      ws.close();
    }, CONNECT_MS);
    ws.onopen = async () => {
      if (this.ws !== ws) return;
      try {
        const hello = await this.request('hello', { client: 'web', deviceName: thisDeviceName });
        if (this.ws !== ws) return;
        if (hello.protocol !== PROTOCOL_VERSION) throw new ApiError('version-mismatch', 'Reload this tab.');
        this.verify = hello.verify;
        this.who = hello.profile;
        this.coach = hello.coach;
        this.coachProviders = hello.coachProviders ?? null;
        this.canStop = hello.canStop === true;
        this.about = hello.about;
        this.newer = hello.newer ?? null;
        this.retryMs = 500;
        this.watch(ws);
        this.state = 'online';
        this.reconnects++;
        this.changes++;
        this.settle();
        this.onlineWaiters.splice(0).forEach((w) => w());
      } catch (err) {
        if (this.ws !== ws) return;
        if (err instanceof ApiError && err.code === 'version-mismatch') this.updateRequired = true;
        this.lost(ws);
        ws.close();
      } finally {
        clearTimeout(handshake);
      }
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.heard = Date.now();
      this.checkSent = null;
      this.onMessage(JSON.parse(String(ev.data)) as ServerMessage);
    };
    ws.onclose = (ev) => {
      clearTimeout(handshake);
      this.lost(ws, ev.code);
    };
  }

  /** The connection is gone: every request waiting on it fails with the offline reason, and reconnecting starts. */
  private lost(ws: WebSocket, code?: number): void {
    if (this.ws !== ws) return;
    this.ws = null;
    clearInterval(this.watchdog);
    const waiting = [...this.pending.values()];
    this.pending.clear();
    if (code === CLOSE_UNAUTHORISED) void this.unpair();
    else this.goOffline();
    for (const p of waiting) {
      if (this.returning && p.again) p.again();
      else p.reject(new ApiError('offline', OFFLINE_REASON));
    }
  }

  /** What waited for the connection goes on: over it, or without it. */
  private settle(): void {
    clearTimeout(this.grace);
    this.grace = undefined;
    this.returning?.settle();
    this.returning = null;
  }

  /** Counts from when somebody looks: a phone in a pocket has all the time it needs. */
  private countGrace(): void {
    clearTimeout(this.grace);
    this.grace = document.visibilityState === 'visible' ? setTimeout(() => {
      if (document.visibilityState !== 'visible') return;
      this.showOffline();
      this.settle();
    }, GRACE_MS) : undefined;
  }

  /**
   * A desktop that sleeps or drops off the Wi-Fi leaves the connection open but silent, and the
   * browser may not notice for minutes. While the page is on screen, a connection quiet for
   * QUIET_MS gets a cheap request; no answer within ANSWER_MS means the desktop is gone. Long jobs
   * such as a Review are not cut short: the desktop answers the check while it works on them.
   */
  private watch(ws: WebSocket): void {
    this.heard = Date.now();
    this.checkSent = null;
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.ws !== ws || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (this.checkSent === null) {
        if (now - this.heard >= QUIET_MS) this.check(ws);
      } else if (now - this.checkSent >= ANSWER_MS) {
        this.lost(ws);
        ws.close();
      }
    }, 1_000);
  }

  /** Any message from the desktop counts as the answer; the settings are a cheap read. */
  private check(ws: WebSocket): void {
    if (this.ws !== ws) return;
    this.checkSent = Date.now();
    this.request('settings.get', {}).catch(() => {
      // a lost connection is handled by lost()
    });
  }

  /** Reconnects at once if offline, or checks an open connection that may have died while the page was away. */
  private wake(): void {
    if ((this.state === 'offline' || this.returning) && !this.ws) {
      if (this.returning) this.countGrace();
      this.retryMs = 500;
      void this.connect();
    } else if (this.state === 'online' && this.ws) this.check(this.ws);
  }

  private showOffline(): void {
    this.state = 'offline';
    this.coach = { state: 'unavailable', reason: OFFLINE_REASON };
  }

  private goOffline(): void {
    clearTimeout(this.retryTimer);
    if (this.state === 'online' && !this.updateRequired) {
      const first = !this.returning;
      if (first) {
        let settle = (): void => undefined;
        const settled = new Promise<void>((resolve) => (settle = resolve));
        this.returning = { settled, settle };
        this.countGrace();
      }
      this.retryTimer = setTimeout(() => void this.connect(), first ? 0 : GRACE_RETRY_MS);
      return;
    }
    this.showOffline();
    if (this.updateRequired) return;
    this.retryTimer = setTimeout(() => void this.connect(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, 10_000);
  }

  private async unpair(): Promise<void> {
    const rejected = this.token;
    this.token = null;
    if (rejected) await clearToken(rejected);
    if (this.token) return;
    this.state = 'unpaired';
    this.coach = { state: 'unavailable', reason: 'This device is not paired.' };
    this.settle();
  }

  /** Resolves once the desktop is reachable. */
  whenOnline(): Promise<void> {
    if (this.state === 'online') return Promise.resolve();
    return new Promise((resolve) => this.onlineWaiters.push(resolve));
  }

  /** A file only a paired device gets, however long it takes. */
  async download(path: string): Promise<Blob | undefined> {
    return this.token ? download(path, STALLED_MS, { authorization: `Bearer ${this.token}` }) : undefined;
  }

  private onMessage(msg: ServerMessage): void {
    if (msg.type === 'event') {
      const e = msg.event;
      if (e.kind === 'coach-status') this.coach = e.status;
      if (e.kind === 'tunnel') this.tunnel = e.tunnel;
      if (e.kind === 'device-paired') this.onDevicePaired?.(e.phone);
      if (e.kind === 'pairing-reset') this.pairingResets++;
      if (e.kind === 'newer-version') this.newer = e.newer;
      if (e.kind === 'chances') this.onChances?.();
      if (e.kind === 'player-picture') this.playerPicture++;
      // One device can send a whole evening at once.
      if (e.kind === 'changed') this.changed ??= setTimeout(() => {
        this.changed = undefined;
        this.changes++;
      }, CHANGES_MS);
      return;
    }
    const p = this.pending.get(msg.id);
    if (!p) return;
    if (msg.type === 'coach.delta') {
      // A second answer isn't put behind the beginning of the first.
      if (msg.text) p.again = undefined;
      p.onDelta?.(msg.text, msg.status, msg.checked, msg.board);
      return;
    }
    if (msg.type === 'progress') {
      p.onProgress?.(msg.done, msg.total);
      return;
    }
    this.pending.delete(msg.id);
    if (msg.type === 'result') p.resolve(msg.data);
    else p.reject(new ApiError(msg.code, msg.until ? `${msg.message} ${tryAgain(msg.until)}` : msg.message));
  }

  request<K extends RequestType>(
    type: K,
    body: RequestBody<K>,
    onDelta?: (text: string, status?: string, checked?: CheckedLine[], board?: ShownBoard) => void,
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<ResponseBody<K>> {
    if (this.returning && type !== 'hello') return this.returning.settled.then(() => this.request(type, body, onDelta, onProgress, signal));
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || (type !== 'hello' && this.state !== 'online')) {
      return Promise.reject(new ApiError('offline', OFFLINE_REASON));
    }
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      const cancel = () => {
        if (this.pending.delete(id) && type === 'coach.ask' && this.ws === ws) {
          void this.request('coach.cancel', { requestId: id }).catch(() => {});
        }
        reject(new ApiError('cancelled', 'Coach request cancelled.'));
      };
      if (signal?.aborted) return cancel();
      signal?.addEventListener('abort', cancel, { once: true });
      this.pending.set(id, {
        resolve: (data) => {
          signal?.removeEventListener('abort', cancel);
          resolve(data as ResponseBody<K>);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', cancel);
          reject(err);
        },
        onDelta,
        onProgress,
        ...(ONLY_ASKS.has(type) ? { again: () => {
          signal?.removeEventListener('abort', cancel);
          this.request(type, body, onDelta, onProgress, signal).then(resolve, reject);
        } } : {}),
      });
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, id, type, ...body }));
    });
  }

  /** Tie the Reviews kept on this device to this tab’s pairing, even when another tab re-pairs. */
  openKeptReviews() {
    return openKeptReviews(this.token);
  }

  /** Called after this device reset pairing and got a fresh token. */
  async adoptToken(token: string): Promise<void> {
    this.token = token;
    await saveToken(token);
  }
}

export const api = new Api();

/** Reads the code from a pairing link (#pair=CODE) and takes it out of the address bar. */
function takePairCode(): string | null {
  const code = new URLSearchParams(location.hash.replace(/^#/, '')).get('pair');
  // The step keeps its state: the router knows the step by it (lib/router.svelte.ts).
  if (code) history.replaceState(history.state, '', `${location.pathname}#/`);
  return code;
}
