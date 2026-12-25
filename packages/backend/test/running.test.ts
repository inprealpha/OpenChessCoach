// Starting, opening again and stopping the app without a terminal, with the real start command.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CoachPort } from '../src/coach/port.ts';
import { CoachRouter } from '../src/coach/router.ts';
import { claimFolder, pairingCodeOf, runningInstance, terminalEnv, withoutSession, type Instance } from '../src/running.ts';
import { client, instance } from './helpers.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
let dataDir: string;
let other: Server | undefined;

beforeEach(() => {
  dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'occ running-')));
});
afterEach(async () => {
  run('--stop');
  await new Promise<void>((resolve) => (other ? other.close(() => resolve()) : resolve()));
  other = undefined;
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
});

function run(...args: string[]) {
  // No Coach on this desktop, so that nothing depends on who is signed in here.
  const env = { ...process.env, CHESS_COACH_CLAUDE: join(tmpdir(), 'no-claude'), CLAUDECODE: '1' };
  return spawnSync(process.execPath, [CLI, '--data-dir', dataDir, ...args], { encoding: 'utf8', env, timeout: 60_000 });
}
const running = () => runningInstance(dataDir) as Promise<Instance>;

describe('the app without a terminal', () => {
  it('keeps running, opens the same copy when started again, and stops', async () => {
    const started = run('--background', '--no-open', '--host', '127.0.0.1');
    expect(started.stderr).toBe('');
    expect(started.stdout).toContain('is running: http://localhost:');
    const first = await running();
    expect(first.pid).toBeGreaterThan(0);

    const again = run('--no-open');
    expect(again.status).toBe(0);
    expect(again.stdout).toContain(`is already running: ${first.url}`);
    expect((await running()).id).toBe(first.id);

    const code = pairingCodeOf(dataDir);
    expect(code).toMatch(/\S{6,}/);
    for (const text of [started.stdout, again.stdout, readFileSync(join(dataDir, 'app.log'), 'utf8')]) expect(text).not.toContain(code);
    if (process.platform !== 'win32') expect(statSync(join(dataDir, 'instance.json')).mode & 0o077).toBe(0);

    expect((await fetch(`${first.url}/api/stop`, { method: 'POST' })).status).toBe(401);
    expect((await fetch(`${first.url}/api/stop`, { method: 'POST', headers: { authorization: `Bearer ${first.id}` } })).status).toBe(401);
    expect(await running()).toBeDefined();
    expect(run('--stop').stdout).toContain('has stopped');
    expect(await running()).toBeUndefined();
    expect(run('--stop').stdout).toContain('is not running');
  }, 60_000);

  it('takes the place of an older copy, however that one was started', async () => {
    run('--background', '--no-open', '--host', '127.0.0.1');
    const old = await running();
    writeFileSync(join(dataDir, 'instance.json'), JSON.stringify({ ...old, version: '0.6.0-beta.1' }));
    expect(run('--background', '--no-open', '--host', '127.0.0.1').stdout).toContain('is running: http://localhost:');
    const now = await running();
    expect(now.id).not.toBe(old.id);
    expect(() => process.kill(old.pid, 0)).toThrow();
    // A newer one stays, as going back could leave its data unread.
    writeFileSync(join(dataDir, 'instance.json'), JSON.stringify({ ...now, version: '99.0.0' }));
    expect(run('--no-open').stdout).toContain('OpenChessCoach 99.0.0 is already running');
    expect((await running()).id).toBe(now.id);
  }, 60_000);

  it('is one copy, however quickly it is started twice', async () => {
    // Looking for a signed-in Claude Code takes seconds on a slow desktop: until then no copy answers yet.
    const claude = join(dataDir, 'claude');
    writeFileSync(claude, '#!/bin/sh\nsleep 2\n');
    chmodSync(claude, 0o755);
    const start = () => new Promise<string>((resolve) => {
      const child = spawn(process.execPath, [CLI, '--data-dir', dataDir, '--background', '--no-open', '--host', '127.0.0.1'], { env: { ...process.env, CHESS_COACH_CLAUDE: claude, ANTHROPIC_API_KEY: '' } });
      let out = '';
      child.stdout.on('data', (chunk: Buffer) => (out += String(chunk)));
      child.on('close', () => resolve(out));
    });
    const said = await Promise.all([start(), start()]);
    const { url, pid } = await running();
    for (const out of said) expect(out).toContain(`is running: ${url}\n`);
    expect(claimFolder(dataDir)).toBe(false);
    expect(run('--stop').stdout).toContain('has stopped');
    expect(() => process.kill(pid, 0)).toThrow();
    // Nobody is left in it.
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', `import { claimFolder } from ${JSON.stringify(new URL('../src/running.ts', import.meta.url).href)}; process.exit(claimFolder(${JSON.stringify(dataDir)}) ? 0 : 1)`]).status).toBe(0);
  }, 60_000);

  it('takes another port when another program has it, except one asked for by number', async () => {
    other = createServer((_req, res) => res.end('{"ok":true}'));
    const port = await new Promise<number>((resolve) => {
      other!.once('error', () => resolve(8737)).listen(8737, '0.0.0.0', () => resolve(8737));
    });
    expect(run('--background', '--no-open').stdout).toMatch(/running: http:\/\/localhost:87(3[89]|4\d)/);
    run('--stop');
    const asked = run('--background', '--no-open', '--port', String(port));
    expect(asked.status).toBe(1);
    expect(asked.stderr).toContain(`Port ${port} is already in use`);
  }, 60_000);

  it('doesn’t open a version before 1.0 that still runs, as if the update had worked', async () => {
    // It says neither its id nor a stop key. In a process of its own: `run` holds this one up.
    const old = spawn(process.execPath, ['-e', "require('http').createServer((q, r) => r.end('{\"ok\":true}')).listen(0, '127.0.0.1', function () { console.log(this.address().port); })"]);
    try {
      const port = await new Promise<string>((resolve) => old.stdout.once('data', (d) => resolve(String(d).trim())));
      writeFileSync(join(dataDir, 'instance.json'), JSON.stringify({ pid: old.pid, version: '0.5.3', url: `http://127.0.0.1:${port}`, dataDir }));
      for (const args of [['--background', '--no-open'], ['--no-open']]) {
        const started = run(...args);
        expect(started.status).toBe(1);
        expect(started.stderr).toContain('OpenChessCoach 0.5.3 is still open');
        expect(started.stdout).not.toContain('running');
      }
      expect(existsSync(join(dataDir, 'coach.sqlite'))).toBe(false);
    } finally {
      old.kill();
    }
  }, 60_000);

  it('is not fooled by the file of a copy that is gone', async () => {
    other = createServer((_req, res) => res.end('{"ok":true,"instance":"somebody else"}'));
    await new Promise<void>((resolve) => other!.listen(0, '127.0.0.1', resolve));
    const { port } = other.address() as { port: number };
    writeFileSync(join(dataDir, 'instance.json'), JSON.stringify({ id: 'gone', stopKey: 'x', pid: process.pid, url: `http://127.0.0.1:${port}`, dataDir }));
    expect(await running()).toBeUndefined();
    writeFileSync(join(dataDir, 'instance.json'), 'half a fi');
    expect(await running()).toBeUndefined();
  });

  it.skipIf(process.platform === 'win32')('takes the terminal’s settings when an icon starts it, and nothing from an agent’s session', async () => {
    const shell = join(dataDir, 'shell');
    writeFileSync(shell, '#!/bin/sh\necho "a greeting"\nexport PATH="/opt/tools:/usr/bin:/bin" KEY_FOR_COACH="two\nlines" HOME=/changed\nexec /bin/sh -c "$2"\n');
    chmodSync(shell, 0o755);
    const env = await terminalEnv({ SHELL: shell, HOME: '/home/somebody', PATH: '/usr/bin:/bin' });
    expect(env).toMatchObject({ PATH: '/opt/tools:/usr/bin:/bin', KEY_FOR_COACH: 'two\nlines', HOME: '/home/somebody' });
    writeFileSync(shell, '#!/bin/sh\nsleep 30\n');
    const kept = { SHELL: shell, PATH: '/usr/bin:/bin' };
    expect(await terminalEnv(kept, 300)).toEqual(kept);
    expect(withoutSession({ CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', PATH: '/bin' })).toEqual({ PATH: '/bin' });
  });

  it('says on a page why it didn’t start, when an icon has no terminal to say it in', () => {
    writeFileSync(join(dataDir, 'coach.sqlite'), 'this is not a database, and far too short to be one');
    const started = run('--icon', '--no-open');
    expect(started.status).toBe(1);
    expect(existsSync(join(dataDir, 'start-problem.html'))).toBe(true);
  }, 60_000);
});

describe('a Coach set up after the app started', () => {
  it('is found without a restart, and one in use stays as it is', async () => {
    const port = (provider: 'claude' | 'codex') => ({ name: provider, provider, supportsEngineTool: false, status: async () => ({ state: 'ready', provider }), ask: async () => ({}) }) as unknown as CoachPort;
    const claude = port('claude');
    const router = new CoachRouter({
      initial: 'off', providers: { claude }, unavailableReasons: { codex: 'Run codex login.' },
      find: async () => ({ providers: { claude: port('claude'), codex: port('codex') }, unavailableReasons: { pi: 'Set up Pi.' } }),
    });
    const app = await instance({ coachPort: router });
    const c = await client(app);
    const available = async () => (await c.request('hello', { client: 'test' })).coachProviders!.filter((p) => p.available).map((p) => p.provider);
    expect(await available()).toEqual(['claude']);
    const found = await c.request('coach.find', {});
    expect(found.filter((p) => p.available).map((p) => p.provider)).toEqual(['claude', 'codex']);
    expect(await available()).toEqual(['claude', 'codex']);
    expect(router.port('claude')).toBe(claude);
    await c.request('settings.update', { coachProvider: 'codex' });
    expect((await c.request('hello', { client: 'test' })).coach.provider).toBe('codex');
  });

  it('can’t be stopped from the app when it has a terminal', async () => {
    const c = await client(await instance());
    expect((await c.request('hello', { client: 'test' })).canStop).toBeUndefined();
    await expect(c.request('app.stop', {})).rejects.toThrow('Ctrl+C');
  });
});
