// Shared by npm and standalone release checks. Only local credentials and CLI discovery
// are simulated. The real desktop, database, pairing, Stockfish and Review are exercised.
// Never forward stdout or stderr to Actions: both may contain private pairing information.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { COACH_PROVIDERS, type CoachSelection } from '@chess-coach/shared/protocol';
import { CoachClient, pairDevice } from '../packages/backend/src/client.ts';
import { appVersion } from '../packages/backend/src/runtime.ts';

const win = process.platform === 'win32';
const version = appVersion();

interface Probe {
  work: string;
  command: string[];
  env: NodeJS.ProcessEnv;
  port: number;
  dataDir: string;
}

/** Keep the package manager's network settings, but never use an owner's login or data. */
export function probeEnv(work: string, path: string): NodeJS.ProcessEnv {
  const home = join(work, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(PATH|CHESS_COACH_.*|OPENCHESSCOACH_.*|PI_.*|CODEX_.*|OPENCODE_.*|.*_API_KEY|.*_TOKEN|.*_CREDENTIALS|.*_SECRET_ACCESS_KEY)$/i.test(k)) delete env[k];
  }
  return {
    ...env, PATH: path, HOME: home, USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'),
    APPDATA: join(home, 'app data'), LOCALAPPDATA: join(home, 'local app data'),
    CHESS_COACH_CLAUDE: join(home, 'missing-claude'), PI_OFFLINE: '1',
  };
}

function launch(probe: Probe, args: string[], overrides: NodeJS.ProcessEnv = {}) {
  const [cmd, ...all] = [...probe.command, ...args];
  const env = { ...probe.env, ...overrides };
  const cwd = probe.work;
  const child = win
    ? spawn([cmd!, ...all].map((a) => /[\s&()^%]/.test(a) ? `"${a}"` : a).join(' '), { env, cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(cmd!, all, { env, cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout?.on('data', (d) => (output += String(d)));
  child.stderr?.on('data', (d) => (output += String(d)));
  const exited = new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code));
  });
  async function stop() {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      else {
        try { process.kill(-child.pid, 'SIGINT'); } catch { /* already stopped */ }
      }
    }
    await bounded(exited, 15_000, 'shutdown').catch((err) => {
      if (child.pid && !win) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already stopped */ }
      }
      throw err;
    });
  }
  return { output: () => output, exited, stop };
}

function bounded<T>(promise: Promise<T>, ms: number, name: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms / 1000}s`)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

async function command(probe: Probe, args: string[], code: number, contains: string[]) {
  const run = launch(probe, args);
  try {
    const status = await bounded(run.exited, 60_000, args.join(' '));
    assert.equal(status, code, `Unexpected exit for ${args.join(' ')}`);
    for (const expected of contains) {
      assert(run.output().includes(expected), `Missing ${expected} in output for ${args.join(' ')}`);
    }
  } finally {
    await run.stop();
  }
}

async function desktop(
  probe: Probe, choice: CoachSelection | undefined, env: NodeJS.ProcessEnv,
  check?: (client: CoachClient, url: string) => Promise<void>,
) {
  const url = `http://127.0.0.1:${probe.port}`;
  const run = launch(probe, [
    '--no-open', '--host', '127.0.0.1', '--port', String(probe.port), '--data-dir', probe.dataDir,
    ...(choice ? ['--coach', choice] : []),
  ], env);
  async function exercise() {
    let exited = false;
    void run.exited.then(() => (exited = true));
    const end = Date.now() + 60_000;
    let code: string | undefined;
    while (!exited && Date.now() < end) {
      code = run.output().match(/Pairing code:\s+(\S+)/)?.[1];
      if (code) break;
      await delay(200);
    }
    assert(code, `Desktop did not start with ${choice ?? 'default settings'}`);
    const page = await fetch(url);
    assert(page.ok && (await page.text()).includes('<div id="app"'), 'Desktop did not serve the web app');
    const token = await pairDevice(url, code, 'release check');
    const client = await CoachClient.connect(url, token);
    try {
      const hello = await client.request('hello', { client: 'release check' });
      assert.equal(hello.version, version);
      assert.equal(hello.verify, false);
      assert.equal(hello.coach.provider, choice ?? 'off');
      if (choice && choice !== 'off') assert.equal(hello.coach.state, 'ready', `${choice} failed local discovery`);
      if (choice === 'off') assert.equal(hello.temptingMoves.source, 'off');
      await check?.(client, url);
    } finally {
      await client.close();
    }
  }
  try {
    await bounded(exercise(), 150_000, choice ?? 'Account-free Review');
  } finally {
    await run.stop();
  }
}

/** Both formats must offer the same commands and an account-free first Review. */
export async function checkPackage(probe: Probe, whileRunning?: (url: string) => Promise<void>): Promise<number> {
  await command(probe, ['--version'], 0, [`OpenChessCoach ${version}`]);
  const usage = probe.command[0] === 'openchesscoach' ? 'openchesscoach' : `npx openchesscoach@${version}`;
  await command(probe, ['--help'], 0, [`Usage: ${usage} [options]`, '--coach', 'off', ...COACH_PROVIDERS, '--support']);
  await command(probe, ['--coach', 'claude', '--no-open'], 2, ['Claude Code is not installed', `${usage} --coach off`, 'Issue: coach-unavailable']);
  console.log('✓ Version, provider choices and recovery instructions match this build.');

  let gameId = 0;
  await desktop(probe, undefined, {}, async (client, url) => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const analysis = await client.request('engine.analyse', { fen });
    assert(analysis.lines.length > 0 && analysis.depth >= 10, 'Stockfish returned no lines');
    const { game } = await client.request('games.importSample', {});
    gameId = game.id;
    const review = await client.request('review.start', { gameId });
    const saved = await client.request('review.get', { gameId });
    assert(!review.counted && review.moments.length > 0, 'Sample must have a key moment and leave the Player Profile alone');
    assert.equal(saved.review?.moves.length, review.moves.length);
    assert.equal(review.moves.length, (await client.request('games.get', { gameId })).moves.length);
    console.log(`✓ First launch without a Coach. Device paired. Engine depth ${analysis.depth}. Saved all ${review.moves.length} sample Move Grades.`);
    if (whileRunning) await whileRunning(url);
  });

  const bin = join(probe.work, 'provider stubs');
  mkdirSync(bin, { recursive: true });
  const claude = join(bin, win ? 'claude.cmd' : 'claude');
  const opencode = join(bin, win ? 'opencode.cmd' : 'opencode');
  writeFileSync(claude, win ? '@echo {"loggedIn":true}\r\n' : '#!/bin/sh\necho \'{"loggedIn":true}\'\n', { mode: 0o755 });
  writeFileSync(opencode, win ? '@exit /b 1\r\n' : '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const credentials = {
    claude: { CHESS_COACH_CLAUDE: claude },
    codex: { CODEX_API_KEY: 'local-check' },
    pi: { GROQ_API_KEY: 'local-check' },
    opencode: { PATH: [bin, probe.env.PATH].join(delimiter) },
  };
  for (const provider of COACH_PROVIDERS) {
    await desktop({ ...probe, dataDir: join(probe.work, provider) }, provider, credentials[provider]);
    console.log(`✓ Selected ${provider} on its own with simulated local setup. No model call.`);
  }
  return gameId;
}

/** Restart, after an upgrade or reinstall, with every provider disabled. */
export async function checkRetainedReview(probe: Probe, gameId: number) {
  await desktop(probe, 'off', {}, async (client) => {
    const { review } = await client.request('review.get', { gameId });
    assert(review && review.moves.length > 0 && review.moments.length > 0, 'Saved sample Review missing');
    console.log('✓ Reopened the saved Review with --coach off.');
  });
}
