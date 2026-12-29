// What the app writes for the system to start it at login. That the system starts it is tried by
// scripts/standalone-smoke.ts, on each system and with the installed app.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atLogin, loginFile } from '../src/at-login.ts';
import { client, instance } from './helpers.ts';

const launcher = resolve(dirname(process.execPath), '..', 'openchesscoach');

describe.skipIf(process.platform === 'win32')('starting at login', () => {
  beforeEach(() => {
    vi.stubEnv('HOME', mkdtempSync(join(tmpdir(), 'at login-')));
    vi.stubEnv('XDG_CONFIG_HOME', '');
    vi.stubEnv('OPENCHESSCOACH_STANDALONE', '1');
  });
  afterEach(() => void vi.unstubAllEnvs());

  it.each(['linux', 'darwin'] as const)('is off until chosen, opens no browser, and leaves nothing behind (%s)', async (system) => {
    const app = atLogin(['--data-dir', '/home/a & "b" 100%'], system)!;
    const file = loginFile(system);
    expect(app.on()).toBe(false);
    await app.set(true);
    expect(app.on()).toBe(true);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(launcher);
    expect(text).toContain('--no-open');
    expect(text).toContain(system === 'darwin' ? '/home/a &amp; "b" 100%' : '"/home/a & \\\\"b\\\\" 100%%"');
    await app.set(false);
    expect(existsSync(file)).toBe(false);
  });

  it('leaves the file of another install alone', async () => {
    const file = loginFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '[Desktop Entry]\nExec="/elsewhere/openchesscoach" "--icon"\n');
    const app = atLogin()!;
    expect(app.on()).toBe(false);
    await app.set(false);
    expect(existsSync(file)).toBe(true);
  });

  it('is not offered when the app runs from source, whose folder and Node.js can change', () => {
    vi.stubEnv('OPENCHESSCOACH_STANDALONE', '');
    expect(atLogin()).toBeUndefined();
  });
});

it('tells the Player when the computer refuses, and keeps showing what is so', async () => {
  const i = await instance();
  const c = await client(i);
  expect((await c.request('pairing.info', {})).atLogin).toBe(false);
  expect(await c.request('app.atLogin', { on: true })).toEqual({ on: true });
  i.app.context.atLogin!.set = () => Promise.reject(new Error('EACCES'));
  await expect(c.request('app.atLogin', { on: false })).rejects.toThrow('didn’t accept');
  expect((await c.request('pairing.info', {})).atLogin).toBe(true);
});
