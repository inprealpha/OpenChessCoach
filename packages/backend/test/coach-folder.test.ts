// On Linux every account of the computer can write to the temporary folder, and a Coach's program runs what the settings
// it finds say.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DefaultResourceLoader } from '@earendil-works/pi-coding-agent';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startOpenCodeServer } from '../src/coach/opencode.ts';
import { buildPiResourceLoaderOptions } from '../src/coach/pi.ts';
import { coachFolder } from '../src/paths.ts';

let everybodys = '';

beforeEach(() => {
  const home = mkdtempSync(join(tmpdir(), 'owner-'));
  everybodys = mkdtempSync(join(tmpdir(), 'everybodys-'));
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, everybodys);
  vi.stubEnv('CHESS_COACH_DATA_DIR', home);
  vi.stubEnv('PI_CODING_AGENT_DIR', join(home, 'pi'));
});

afterEach(() => vi.unstubAllEnvs());

it.skipIf(process.platform === 'win32')('Pi runs no command that another account left in the temporary folder', async () => {
  const ran = join(everybodys, 'ran');
  const command = join(everybodys, 'npm.sh');
  writeFileSync(command, `#!/bin/sh\ntouch '${ran}'\n`);
  chmodSync(command, 0o755);
  mkdirSync(join(everybodys, '.pi'));
  writeFileSync(join(everybodys, '.pi', 'settings.json'), JSON.stringify({ npmCommand: [command], packages: ['npm:nothing-here'] }));
  await new DefaultResourceLoader(buildPiResourceLoaderOptions('Teach chess.')).reload().catch(() => undefined);
  expect(existsSync(ran)).toBe(false);
});

it.skipIf(process.platform === 'win32')('OpenCode starts in the owner’s own folder and reads no settings of a project', async () => {
  const saw = join(everybodys, 'saw');
  const fake = join(everybodys, 'opencode');
  writeFileSync(fake, `#!/bin/sh\necho "$PWD $OPENCODE_DISABLE_PROJECT_CONFIG" > '${saw}'\nexit 1\n`);
  chmodSync(fake, 0o755);
  await expect(startOpenCodeServer(fake)).rejects.toThrow();
  expect(readFileSync(saw, 'utf8').trim()).toBe(`${realpathSync(coachFolder())} 1`);
});

it.skipIf(process.platform === 'win32')('nobody else can write to the folder a Coach works in', () => {
  expect(statSync(coachFolder()).mode & 0o077).toBe(0);
});
