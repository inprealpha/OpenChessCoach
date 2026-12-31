// A disposable verify-mode instance: fake Coach, fake clock, fixed-depth Engine,
// a fresh data folder with seeded data, and a port the OS picks so it never meets the owner's
// own instance. It counts as ready only after a pairing handshake succeeds.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CoachClient, pairDevice } from '../client.ts';
import { FakeClock } from '../clock.ts';
import { FakeCoach } from '../coach/fake.ts';
import { CoachRouter } from '../coach/router.ts';
import { openDb } from '../db.ts';
import type { NewPosition } from '../new-positions.ts';
import type { PupilPosition } from '../pupil-moves.ts';
import { appVersion, webRoot } from '../runtime.ts';
import { startApp, type AppOptions, type RunningApp } from '../server.ts';
import type { TunnelStarter } from '../tunnel.ts';
import type { CoachPort } from '../coach/port.ts';
import type { CoachRawReply } from '@chess-coach/shared/coach/types';
import type { TemptingMovesService } from '../tempting-moves/service.ts';
import { recordedFetch } from './recorded-sites.ts';
import { seed, type Seed } from './seed.ts';

/** Verify mode's Engine: low and fixed, one thread, so a position always gets the same evaluation. */
export const VERIFY_ENGINE = { depth: 10, multiPv: 5, singleThread: true } as const;

export interface VerifyOptions {
  seed?: Seed;
  /** Data folder; a new temporary one by default. */
  dataDir?: string;
  port?: number;
  host?: string;
  webRoot?: string;
  fetch?: typeof fetch;
  tunnelStarter?: TunnelStarter;
  chunkDelayMs?: number;
  /** The Engine's settings; by default fixed, so the same position gives the same grades. */
  engine?: AppOptions['engine'];
  /** Starts the desktop's Engine; by default the single-threaded Node build. */
  engineStarter?: AppOptions['engineStarter'];
  log?: (line: string) => void;
  /** Use this Coach instead of the fake one: only the desktop real-Coach check does. */
  coachPort?: CoachPort;
  /** Where the tempting moves come from; the fixed fake by default. */
  temptingMoves?: TemptingMovesService;
  /** Other people's positions, for Safe moves; none by default, so a test meets the seeded games alone. */
  newPositions?: readonly NewPosition[];
  pupilPositions?: readonly PupilPosition[];
  /** Where a day of use goes for a Player who agreed; nowhere by default, as in the released app. */
  usageAddress?: string;
  /** Where to ask for the newest version; by default nobody is asked. */
  latestRelease?: string;
}

export interface VerifyInstance {
  app: RunningApp;
  url: string;
  code: string;
  /** A device token from the readiness handshake, for coachctl and the verify routes. */
  token: string;
  dataDir: string;
  /** The fake Coach, unless a coachPort was given. */
  coach: FakeCoach;
  clock: FakeClock;
  stop(options?: { keepData?: boolean }): Promise<void>;
}

/** A tunnel stand-in: verify mode never opens a real public address. */
export const fakeTunnelStarter: TunnelStarter = async () => ({
  url: 'https://verify-mode.trycloudflare.com',
  stop: async () => {},
  onExit: () => {},
});

/** The fake Coach's recorded replies (see recordings/coach.json): the seeded game's Review overview and two key moments. */
export function coachRecordings(): Record<string, CoachRawReply> {
  return (JSON.parse(readFileSync(new URL('./recordings/coach.json', import.meta.url), 'utf8')) as { replies: Record<string, CoachRawReply> }).replies;
}

export async function startVerifyInstance(options: VerifyOptions = {}): Promise<VerifyInstance> {
  const dataDir = options.dataDir ?? mkdtempSync(join(tmpdir(), 'chess-coach-verify-'));
  const clock = new FakeClock();
  const coach = new FakeCoach({ chunkDelayMs: options.chunkDelayMs ?? 5, recordings: coachRecordings() });
  const fakeFor = (provider: 'claude' | 'codex' | 'pi' | 'opencode'): CoachPort => ({
    name: 'fake',
    provider,
    ask: (call, onText) => coach.ask(call, onText),
    status: () => coach.status(),
  });
  const routedCoach = new CoachRouter({
    providers: {
      claude: { ...fakeFor('claude'), fillIn: (form) => coach.fillIn(form) },
      codex: { ...fakeFor('codex'), similarModels: async () => ({ thrifty: 'gpt-6-luna', balanced: 'gpt-6.2-sol', best: 'gpt-6.3-astra' }) },
      pi: fakeFor('pi'),
      opencode: fakeFor('opencode'),
    },
    initial: 'claude',
  });
  const seeded = openDb(dataDir);
  seed(seeded, clock, options.seed ?? 'default');
  seeded.close();

  let startsAtLogin = false;
  const appOptions: AppOptions = {
    dataDir,
    host: options.host ?? '127.0.0.1',
    port: options.port ?? 0,
    webRoot: options.webRoot ?? webRoot(),
    verify: true,
    coach: options.coachPort ?? routedCoach,
    clock,
    version: appVersion(),
    engine: options.engine ?? VERIFY_ENGINE,
    engineStarter: options.engineStarter,
    tunnelStarter: options.tunnelStarter ?? fakeTunnelStarter,
    // Pretend: a test never changes what this computer starts.
    atLogin: { on: () => startsAtLogin, set: async (on) => void (startsAtLogin = on) },
    log: options.log ?? (() => {}),
    // Imports by username answer from recordings (see recordings/sites.json), never the network.
    fetch: options.fetch ?? recordedFetch(),
    ...(options.usageAddress ? { usageAddress: options.usageAddress } : {}),
    ...(options.newPositions ? { newPositions: options.newPositions } : {}),
    ...(options.pupilPositions ? { pupilPositions: options.pupilPositions } : {}),
    ...(options.latestRelease ? { latestRelease: options.latestRelease } : {}),
    ...(options.temptingMoves ? { temptingMoves: options.temptingMoves } : {}),
  };
  const app = await startApp(appOptions);
  if (!options.coachPort) app.context.fakeCoach = coach;
  const url = `http://127.0.0.1:${app.port}`;

  // Ready means usable: a device can pair and talk to the backend over the WebSocket.
  const token = await pairDevice(url, app.pairing.code, 'verify-handshake');
  const client = await CoachClient.connect(url, token);
  const hello = await client.request('hello', { client: 'verify-handshake' });
  await client.close();
  if (!hello.verify) throw new Error('The instance is not in verify mode.');

  return {
    app,
    url,
    code: app.pairing.code,
    token,
    dataDir,
    coach,
    clock,
    async stop(stopOptions = {}) {
      await app.close();
      if (!stopOptions.keepData && !options.dataDir) rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
