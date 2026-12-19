// Install the release tarball once and exercise its CLI through npx in an isolated home.
//   node scripts/package-smoke.ts openchesscoach-<version>.tgz
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkPackage, checkRetainedReview, probeEnv } from './package-probe.ts';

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
  writeFileSync(join(work, 'package.json'), '{"private":true}');
  const args = ['install', '--engine-strict', '--no-audit', '--no-fund', '--prefer-offline'];
  const installed = win
    ? spawnSync(`npm.cmd ${args.join(' ')} "${resolve(tarball)}"`, { cwd: work, env, shell: true, stdio: 'inherit' })
    : spawnSync('npm', [...args, resolve(tarball)], { cwd: work, env, stdio: 'inherit' });
  if (installed.status !== 0) throw new Error('The release tarball failed to install');
  const probe = {
    work, env, command: [win ? 'npx.cmd' : 'npx', '--offline', '--no-install', 'openchesscoach'],
    port: 18000 + Math.floor(Math.random() * 1000),
    dataDir: join(work, 'data dir'),
  };
  const id = await checkPackage(probe);
  await checkRetainedReview(probe, id);
  console.log('The npm package check passed.');
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
