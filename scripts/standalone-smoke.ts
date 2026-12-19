// Exercise native install, first Review, update, removal and reinstall. The launcher
// gets a PATH without system Node.js or npm. All game and pairing data is disposable.
//   node scripts/standalone-smoke.ts dist-standalone/openchesscoach-<target>.<ext>
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { checkPackage, checkRetainedReview, probeEnv } from './package-probe.ts';
import { appVersion } from '../packages/backend/src/runtime.ts';
import { parseShasums, sha256File } from './build-standalone.ts';

const win = process.platform === 'win32';
const mac = process.platform === 'darwin';
const testWinSystem = win && process.env.RUNNER_ENVIRONMENT === 'github-hosted';
const input = process.argv[2];
if (!input) throw new Error('Usage: node scripts/standalone-smoke.ts <openchesscoach-target.(zip|tar.gz)>');
const archive = resolve(input);
// PowerShell expands short Windows temp paths (e.g. RUNNER~1) before writing PATH.
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'coach standalone-')));
const home = join(work, 'home');
const installDir = join(work, "install O'Brien");
const binDir = join(work, 'bin dir');
const dataDir = join(work, 'data dir');
const launcher = win ? join(installDir, 'openchesscoach.cmd') : join(binDir, 'openchesscoach');
const existingBin = join(work, 'existing bin');

function getUserPath(): string {
  return execFileSync('powershell.exe', ['-NoProfile', '-Command', "[Environment]::GetEnvironmentVariable('Path', 'User')"], {
    encoding: 'utf8',
  }).trim();
}

function setUserPath(value: string): void {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', "[Environment]::SetEnvironmentVariable('Path', $env:OCC_TEST_PATH, 'User')"], {
    env: { ...process.env, OCC_TEST_PATH: value },
    stdio: 'pipe',
  });
}

function shortcut(): { exists: boolean; target?: string; args?: string } {
  const raw = execFileSync(
    'powershell.exe',
    [
      '-NoProfile', '-Command',
      "$p = Join-Path ([Environment]::GetFolderPath('Programs')) 'OpenChessCoach.lnk'; " +
        "if (Test-Path $p) { $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($p); " +
        '@{ exists = $true; target = $sc.TargetPath; args = $sc.Arguments } | ConvertTo-Json -Compress } ' +
        'else { @{ exists = $false } | ConvertTo-Json -Compress }',
    ],
    { encoding: 'utf8' },
  ).trim();
  return JSON.parse(raw);
}

function cleanPath(): string {
  if (win) {
    const blocked = ['node.exe', 'npm.cmd', 'npx.cmd', 'claude.exe', 'claude.cmd'];
    const kept = (process.env.PATH ?? '').split(delimiter).filter(d => d && !blocked.some(name => existsSync(join(d, name))));
    return [testWinSystem ? getUserPath() : installDir, ...kept].join(delimiter);
  }
  // Some distros keep Node in /usr/bin alongside the essential launcher utilities.
  const tools = join(work, 'system tools');
  mkdirSync(tools);
  for (const name of ['sh', 'dirname', 'readlink', 'which', 'uname']) {
    symlinkSync(execFileSync('which', [name], { encoding: 'utf8' }).trim(), join(tools, name));
  }
  if (mac) {
    // Let a fresh Terminal discover the launcher through the installer's .zshrc entry.
    const path = execFileSync('/bin/zsh', ['-ic', 'print -r -- "$PATH"'], {
      env: { HOME: home, PATH: tools }, encoding: 'utf8',
    }).trim();
    assert(path.split(delimiter).includes(binDir), 'A fresh zsh did not find the launcher directory');
    return path;
  }
  return [binDir, tools].join(delimiter);
}

function installer(uninstall: boolean, refusal?: RegExp, cwd = work, zip = archive): void {
  const script = join(dirname(archive), win ? 'install.ps1' : 'install.sh');
  const args = win
    ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-InstallDir', installDir,
      ...(uninstall ? ['-Uninstall'] : ['-Archive', zip]), ...(testWinSystem ? [] : ['-NoPath', '-NoShortcut'])]
    : [script, '--install-dir', installDir, '--bin-dir', binDir, ...(uninstall ? ['--uninstall'] : ['--archive', archive])];
  const start = Date.now();
  const run = spawnSync(win ? 'powershell.exe' : mac ? '/bin/bash' : 'bash', args, {
    env: win ? process.env : { ...process.env, HOME: home, ZDOTDIR: home, SHELL: mac ? '/bin/zsh' : '/bin/bash', XDG_DATA_HOME: '' },
    cwd, encoding: 'utf8', timeout: 15 * 60_000,
  });
  if (refusal) {
    assert.notEqual(run.status, 0, 'Installer should have refused');
    assert.match(run.stderr.replace(/\s+/g, ' '), refusal);
    assert(existsSync(launcher), 'Refused operation removed the launcher');
    return;
  }
  if (run.status !== 0) throw new Error(`Installer exited ${run.status}. ${run.stderr.slice(-500)}`);
  if (run.stdout.includes('Waiting for Windows')) console.log('✓ Folder rename succeeded after a temporary lock.');
  assert.equal(existsSync(launcher), !uninstall);
  assert.equal(existsSync(installDir), !uninstall);
  assert(run.stdout.includes(appVersion()), 'Missing build on installer receipt');
  assert(!run.stdout.includes('Claude Pro/Max'), 'A new install must not tell everyone to pay for Claude');
  if (testWinSystem) {
    const parts = getUserPath().split(';');
    assert(parts.includes(existingBin), 'Unrelated Windows PATH entry lost');
    const matches = parts.filter(d => d.toLowerCase() === installDir.toLowerCase());
    assert.equal(matches.length, uninstall ? 0 : 1, 'Expected exactly one launcher entry while installed and none after removal');
    const sc = shortcut();
    assert.equal(sc.exists, !uninstall, 'Check Start Menu shortcut');
    if (!uninstall && sc.target && sc.args) {
      const line = `"${sc.target}" ${sc.args.replace("openchesscoach.cmd'", "openchesscoach.cmd' --help")}`;
      const launched = spawnSync(line, { shell: true, cwd: work, timeout: 30_000, encoding: 'utf8' });
      assert(launched.status === 0 && launched.stdout.includes('Usage: openchesscoach [options]'), 'Shortcut failed with apostrophe and space');
    }
  }
  console.log(`✓ ${uninstall ? 'Uninstalled' : 'Installed'} ${appVersion()} in ${Date.now() - start} ms.`);
}

const savedUserPath = testWinSystem ? getUserPath() : null;
try {
  const sums = parseShasums(readFileSync(join(dirname(archive), 'SHA256SUMS.txt'), 'utf8'));
  for (const file of [archive, join(dirname(archive), 'install.sh'), join(dirname(archive), 'install.ps1')]) {
    assert.equal(sha256File(file), sums.get(basename(file)), 'Build checksum mismatch');
  }
  mkdirSync(home);
  if (testWinSystem) {
    assert(!shortcut().exists, 'Use a clean Windows CI runner');
    setUserPath(existingBin);
  }
  installer(false);
  const probe = {
    work, env: probeEnv(work, cleanPath()), dataDir,
    port: 19000 + Math.floor(Math.random() * 1000), command: ['openchesscoach'],
  };
  const id = await checkPackage(probe, async url => {
    installer(true, /running|locked/);
    assert.equal((await fetch(url)).status, 200, 'Running app became unreachable after refused removal');
    console.log('✓ Removal refused while running. Launcher and web app still work.');
  });
  if (win) {
    // A terminal whose current folder is the installation keeps Windows from renaming it.
    const path = testWinSystem ? getUserPath() : null;
    installer(true, /close any terminal/i, installDir);
    installer(false, /close any terminal/i, installDir);
    const partial = join(work, 'partial.zip');
    copyFileSync(archive, partial);
    truncateSync(partial, statSync(partial).size - 4096);
    installer(false, /download a fresh copy/i, work, partial);
    if (path !== null) {
      assert.equal(getUserPath(), path);
      assert(shortcut().exists, 'Refused operation removed the shortcut');
    }
    await checkRetainedReview(probe, id);
    console.log('✓ Locked folder and incomplete ZIP refused. Existing installation and Review still work.');
  }
  installer(false);
  await checkRetainedReview(probe, id);
  if (win) {
    // Unlike the permanent lock above, this process releases the folder during the retry window.
    spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2000)'], { cwd: installDir, stdio: 'ignore' });
  }
  installer(true);
  assert(existsSync(join(dataDir, 'coach.sqlite')), 'Removal deleted the database');
  installer(false);
  await checkRetainedReview(probe, id);
  installer(true);
  console.log('The standalone check passed without system Node.js.');
} finally {
  if (savedUserPath !== null) setUserPath(savedUserPath);
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
