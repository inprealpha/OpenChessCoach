// Install the release tarball once and exercise its CLI through npx in an isolated home.
//   node scripts/package-smoke.ts openchesscoach-<version>.tgz
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkPackage, checkRetainedReview, checkUpdate, probeEnv } from './package-probe.ts';

const tarball = process.argv[2];
if (!tarball) throw new Error('Usage: node scripts/package-smoke.ts <openchesscoach-x.y.z.tgz>');
const work = mkdtempSync(join(tmpdir(), 'coach smoke-'));
const win = process.platform === 'win32';
try {
  const env = {
    ...probeEnv(work, process.env.PATH ?? ''),
    npm_config_cache: process.env.npm_config_cache ?? join(work, 'npm cache'),
    npm_config_update_notifier: 'false',
  };
  // Repeating npx --package <local file> re-extracts the large tarball and checks
  // optional platform binaries on every command, even --help.
  const install = (dir: string, what: string) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{"private":true}');
    const args = ['install', '--engine-strict', '--no-audit', '--no-fund', '--prefer-offline'];
    const installed = win
      ? spawnSync(`npm.cmd ${args.join(' ')} "${what}"`, { cwd: dir, env, shell: true, stdio: 'inherit' })
      : spawnSync('npm', [...args, what], { cwd: dir, env, stdio: 'inherit' });
    if (installed.status !== 0) throw new Error(`${what} failed to install`);
  };
  install(work, resolve(tarball));
  const probe = {
    work, env, command: [win ? 'npx.cmd' : 'npx', '--offline', '--no-install', 'openchesscoach'],
    port: 18000 + Math.floor(Math.random() * 1000),
    dataDir: join(work, 'data dir'),
  };
  const id = await checkPackage(probe);
  await checkRetainedReview(probe, id);
  // What Players have now: the version npm gives them.
  const released = join(work, 'released');
  install(released, 'openchesscoach@latest');
  const updated = { ...probe, dataDir: join(work, 'data from before') };
  await checkUpdate({ ...updated, work: released }, updated);
  console.log('The npm package check passed.');
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
