// Away-from-home access through a Cloudflare quick tunnel. Off by default. Pairing
// applies exactly as on the LAN: the tunnel only forwards to the same port.
import { spawn, type ChildProcess } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { chmodSync, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import type { TunnelState } from '@chess-coach/shared/protocol';
import { savingProblem } from './errors.ts';

export interface RunningTunnel {
  url: string;
  stop(): Promise<void>;
  /** Called when the tunnel process exits on its own. */
  onExit(cb: () => void): void;
}

/** Starts a tunnel to `localUrl` and resolves once its public HTTPS address is known. Until then `signal` ends it. */
export type TunnelStarter = (localUrl: string, dataDir: string, log: (line: string) => void, signal: AbortSignal) => Promise<RunningTunnel>;

interface Options {
  localUrl: string;
  dataDir: string;
  onChange: (state: TunnelState) => void;
  log: (line: string) => void;
  starter?: TunnelStarter;
  /** Whether this desktop reaches the internet, asked every `askAgainMs`. A stand-in tunnel needs none. */
  online?: () => Promise<boolean>;
  askAgainMs?: number;
}

/** A tunnel that held this long counts as one that works: when it stops, it isn't one that keeps stopping. */
const SETTLED_MS = 60_000;

export class TunnelManager {
  private readonly options: Options;
  private current: RunningTunnel | undefined;
  private status: TunnelState = { enabled: false, status: 'off', url: null };
  private starting: AbortController | undefined;
  private restarts = 0;

  constructor(options: Options) {
    this.options = options;
  }

  state(): TunnelState {
    return { ...this.status };
  }

  /**
   * `patient` when nobody is waiting at the screen: the app can start before the Wi-Fi is up, and
   * then the tunnel starts once it is. Somebody who asks for it hears at once why it doesn't.
   */
  async start({ patient = false } = {}): Promise<void> {
    if (this.current) return;
    this.starting?.abort();
    const { signal } = (this.starting = new AbortController());
    this.set({ enabled: true, status: 'starting', url: null });
    try {
      const online = this.options.online ?? (this.options.starter ? async () => true : reachesCloudflare);
      while (patient && !(await online())) {
        await delay(this.options.askAgainMs ?? 5_000, undefined, { signal });
      }
      signal.throwIfAborted();
      const starter = this.options.starter ?? startCloudflared;
      const tunnel = await starter(this.options.localUrl, this.options.dataDir, this.options.log, signal);
      if (signal.aborted) {
        await tunnel.stop();
        return;
      }
      this.current = tunnel;
      const since = Date.now();
      this.set({ enabled: true, status: 'running', url: tunnel.url });
      tunnel.onExit(() => {
        if (this.current !== tunnel) return;
        this.current = undefined;
        if (Date.now() - since > SETTLED_MS) this.restarts = 0;
        // A quick tunnel gets a new address every time it starts; the new QR code follows the change event.
        if (this.restarts++ < 3) {
          this.options.log('The tunnel stopped; starting a new one.');
          this.start({ patient: true }).catch(() => undefined);
        } else this.set({ enabled: true, status: 'error', url: null, error: 'The tunnel keeps stopping. Untick and tick the box to try again.' });
      });
    } catch (err) {
      if (signal.aborted) return;
      this.set({ enabled: true, status: 'error', url: null, error: savingProblem(err) ?? (err instanceof Error ? err.message : String(err)) });
      throw err;
    }
  }

  async stop(): Promise<void> {
    this.starting?.abort();
    this.restarts = 0;
    const t = this.current;
    this.current = undefined;
    if (t) await t.stop();
    if (this.status.status !== 'off') this.set({ enabled: false, status: 'off', url: null });
  }

  private set(state: TunnelState): void {
    this.status = state;
    this.options.onChange(this.state());
  }
}

const reachesCloudflare = () => lookup('api.trycloudflare.com').then(() => true, () => false);

const RELEASES = 'https://github.com/cloudflare/cloudflared/releases/latest/download';

const CLOUDFLARED = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';

function cloudflaredAsset(): { name: string; archive: boolean } {
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'arm' ? 'arm' : 'amd64';
  if (process.platform === 'win32') return { name: `cloudflared-windows-${arch === 'arm64' ? 'amd64' : arch}.exe`, archive: false };
  if (process.platform === 'darwin') return { name: `cloudflared-darwin-${arch === 'arm64' ? 'arm64' : 'amd64'}.tgz`, archive: true };
  return { name: `cloudflared-linux-${arch}`, archive: false };
}

/** The app's own cloudflared. Its folder names the system: a data folder brought from a Mac would otherwise have Linux run the Mac's program for ever. */
export const ownCloudflared = (dataDir: string) => join(dataDir, 'bin', `${process.platform}-${process.arch}`, CLOUDFLARED);

/** Finds cloudflared on PATH or in the data folder, downloading it on first use. */
export async function ensureCloudflared(dataDir: string, log: (line: string) => void, signal?: AbortSignal): Promise<string> {
  const local = ownCloudflared(dataDir);
  if (existsSync(local)) return local;
  for (const dir of (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    if (dir && existsSync(join(dir, CLOUDFLARED))) return join(dir, CLOUDFLARED);
  }
  mkdirSync(dirname(local), { recursive: true });
  const asset = cloudflaredAsset();
  log(`Downloading cloudflared (${asset.name}) for the away-from-home tunnel…`);
  const res = await fetch(`${RELEASES}/${asset.name}`, signal ? { signal } : {}).catch(() => {
    throw new Error('Couldn’t download cloudflared, the program behind the tunnel. Check the desktop’s internet connection, then try again.');
  });
  if (!res.ok || !res.body) throw new Error(`Could not download cloudflared (HTTP ${res.status}).`);
  const tmp = `${local}.download${asset.archive ? '.tgz' : ''}`;
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(tmp));
  if (asset.archive) {
    await new Promise<void>((resolve, reject) => {
      const tar = spawn('tar', ['-xzf', tmp, '-C', dirname(local)]);
      tar.on('error', reject).on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Could not unpack cloudflared.'))));
    });
  } else renameSync(tmp, local);
  if (process.platform !== 'win32') chmodSync(local, 0o755);
  return local;
}

/** A cloudflared that the system won't run, as when an antivirus blocks it. The app's own copy goes, so the next try downloads a new one. */
function blocked(dataDir: string, bin: string, err: NodeJS.ErrnoException): Error {
  if (bin === ownCloudflared(dataDir)) rmSync(bin, { force: true });
  return new Error(`This desktop doesn’t let cloudflared run, the program behind the tunnel (${err.code ?? err.message}). An antivirus can be the reason.`);
}

export const startCloudflared: TunnelStarter = async (localUrl, dataDir, log, signal) => {
  const bin = await ensureCloudflared(dataDir, log, signal);
  signal.throwIfAborted();
  let child: ChildProcess;
  try {
    child = spawn(bin, ['tunnel', '--no-autoupdate', '--url', localUrl], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (err) {
    throw blocked(dataDir, bin, err as Error);
  }
  const url = await new Promise<string>((resolve, reject) => {
    const giveUp = (why: Error) => {
      clearTimeout(timer);
      child.kill();
      reject(why);
    };
    const timer = setTimeout(() => giveUp(new Error('The tunnel did not start within 45 seconds.')), 45_000);
    signal.addEventListener('abort', () => giveUp(new Error('The tunnel was turned off.')), { once: true });
    // Heard for as long as it runs: an error nobody hears stops the app.
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(blocked(dataDir, bin, err));
    });
    const scan = (chunk: Buffer) => {
      // Not the address cloudflared asks for a tunnel, which its error without internet names.
      const m = String(chunk).match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    };
    child.stdout?.on('data', scan);
    child.stderr?.on('data', scan);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`cloudflared exited (code ${code}) before the tunnel was ready.`));
    });
  });
  const exitCallbacks: (() => void)[] = [];
  child.on('exit', () => exitCallbacks.forEach((cb) => cb()));
  return {
    url,
    onExit: (cb) => exitCallbacks.push(cb),
    stop: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', () => resolve());
        child.kill();
      }),
  };
};
