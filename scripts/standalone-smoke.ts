// Exercise native install, first Review, update, removal and reinstall. The launcher
// gets a PATH without system Node.js or npm. All game and pairing data is disposable.
//   node scripts/standalone-smoke.ts dist-standalone/openchesscoach-<target>.<ext>
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer, get, type IncomingMessage } from 'node:http';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { homedir, tmpdir, userInfo } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkPackage, checkRetainedReview, probeEnv } from './package-probe.ts';
import { loginFile } from '../packages/backend/src/at-login.ts';
import { defaultDataDir } from '../packages/backend/src/paths.ts';
import { appVersion } from '../packages/backend/src/runtime.ts';
import { pairingCodeOf, runningInstance } from '../packages/backend/src/running.ts';
import { CoachClient, pairDevice } from '../packages/backend/src/client.ts';
import { parseShasums, SETUP, sha256File } from './build-standalone.ts';

// Node gives each address of localhost 250 ms, too little while the icon opens a browser on a busy CI Mac.
setDefaultAutoSelectFamilyAttemptTimeout(10_000);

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

/** The command Windows keeps to remove the app, from Settings → Apps. */
function listed(): string | undefined {
  return execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OpenChessCoach' -ErrorAction SilentlyContinue).UninstallString"], { encoding: 'utf8' }).trim() || undefined;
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
      ...(uninstall ? ['-Uninstall'] : ['-NoStart', '-Archive', zip]), ...(testWinSystem ? [] : ['-NoPath', '-NoShortcut'])]
    : [script, '--install-dir', installDir, '--bin-dir', binDir, ...(uninstall ? ['--uninstall'] : ['--no-start', '--archive', archive])];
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
  for (const what of ['folder', 'shortcut']) {
    if (run.stdout.includes(`Waiting for Windows to release the ${what}`)) console.log(`✓ Went on after a temporary lock of the ${what}.`);
  }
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
      const line = `"${sc.target}" ${sc.args.replace('--icon', '--help')}`;
      const launched = spawnSync(line, { shell: true, cwd: work, timeout: 30_000, encoding: 'utf8' });
      assert(launched.status === 0 && launched.stdout.includes('Usage: openchesscoach [options]'), 'Shortcut failed with apostrophe and space');
    }
  }
  console.log(`✓ ${uninstall ? 'Uninstalled' : 'Installed'} ${appVersion()} in ${Date.now() - start} ms.`);
}

/**
 * The line from INSTALL.md, word for word but for its address, which is a copy of the release served
 * here. Then the next day: the app is gone, and its icon opens it. GitHub's machines are thrown
 * away, so there it uses the real home folder: that is where the system looks for icons.
 */
async function pastedLine(): Promise<void> {
  if (win && !testWinSystem) return;
  const folder = dirname(archive);
  const release = createServer((req, res) => {
    const file = join(folder, basename(req.url ?? ''));
    if (existsSync(file) && statSync(file).isFile()) res.setHeader('content-type', 'application/octet-stream').end(readFileSync(file));
    else res.writeHead(404).end();
  });
  await new Promise<void>((ready) => release.listen(0, '127.0.0.1', ready));
  const from = `http://127.0.0.1:${(release.address() as { port: number }).port}`;
  const own = process.env.RUNNER_ENVIRONMENT === 'github-hosted' ? homedir() : join(work, 'pasted home');
  mkdirSync(own, { recursive: true });
  const env = {
    ...process.env, HOME: own, OPENCHESSCOACH_DOWNLOAD_URL: from, XDG_DATA_HOME: '', XDG_CONFIG_HOME: '',
    CHESS_COACH_CLAUDE: '', CLAUDECODE: '1',
    // As in an agent that was started from PowerShell 7.
    ...(win ? { PSModulePath: `C:\\Program Files\\PowerShell\\7\\Modules;${process.env.PSModulePath ?? ''}` } : {}),
    ...(mac || win ? {} : { SHELL: '/bin/bash', DISPLAY: '', WAYLAND_DISPLAY: '' }),
  };
  const written = (file: string, after = '') => {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert(text.includes(after), `${file} has “${after}”`);
    const lines = [...text.slice(text.indexOf(after)).matchAll(/```sh\r?\n(.+?)\r?\n```/g)].map((m) => m[1]!);
    const line = lines[win ? 1 : 0]?.replace('https://github.com/inprealpha/OpenChessCoach/releases/latest/download', from);
    assert(line?.includes(from), `${file} has one line for macOS and Linux and one for Windows, for the latest release`);
    return line;
  };
  const line = written('INSTALL.md');
  const removal = written('INSTALL.md', '## Remove the app');
  const say = async (shell: string | true, more = '', said = line) => {
    const child = spawn(said + more, { shell, env, cwd: work, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', (d) => (text += String(d)));
    child.stderr.on('data', (d) => (text += String(d)));
    // 'close' waits for the output too: an app that kept it open would leave an agent waiting for ever.
    const ended = new Promise((done) => child.on('exit', done));
    const closed = new Promise((done) => child.on('close', done));
    const code = await Promise.race([ended, delay(5 * 60_000, 'nothing', { ref: false })]);
    assert.notEqual(code, 'nothing', `The pasted line didn't end: ${text.slice(-600)}`);
    assert.notEqual(await Promise.race([closed, delay(20_000, 'open', { ref: false })]), 'open', `The app kept the line's output open: ${text.slice(-600)}`);
    assert.equal(code, 0, `The pasted line failed: ${text.slice(-600)}`);
    return text;
  };
  const data = win || own === homedir() ? defaultDataDir() : join(own, '.local', 'share', 'ai-chess-coach');
  const bin = join(own, 'only my terminal knows');
  const running = async (what: string) => {
    for (let i = 0; i < 300; i++) {
      const found = await runningInstance(data);
      if (found) return found;
      await delay(200);
    }
    throw new Error(`Not running: ${what}`);
  };
  try {
    let start = Date.now();
    const said = await say(true);
    const first = await running('after the pasted line');
    console.log(`✓ The pasted line installed the app and it answers, ${((Date.now() - start) / 1000).toFixed(1)} s without the download.`);
    assert(said.includes(`running: ${first.url}`), 'The line does not say it worked');
    const code = pairingCodeOf(data);
    assert(code && !said.includes(code) && !readFileSync(join(data, 'app.log'), 'utf8').includes(code), 'The pairing code was printed');

    // The next day. A Claude Code that only the owner's terminal finds has to be found from the icon too.
    process.kill(first.pid);
    while (await runningInstance(data)) await delay(100);
    if (!win) {
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho \'{"loggedIn":true}\'\n', { mode: 0o755 });
      const shell = mac ? (userInfo().shell ?? '/bin/zsh') : '/bin/bash';
      // bash reads only the first of these that is there.
      const login = shell.endsWith('zsh') ? '.zprofile' : (['.bash_profile', '.bash_login'].find((name) => existsSync(join(own, name))) ?? '.profile');
      appendFileSync(join(own, login), `\nexport PATH="${bin}:$PATH"\n`);
    }
    start = Date.now();
    if (win) {
      execFileSync('powershell.exe', ['-NoProfile', '-Command', "Start-Process (Join-Path ([Environment]::GetFolderPath('Programs')) 'OpenChessCoach.lnk')"]);
    } else if (mac) {
      const app = join(own, 'Applications', 'OpenChessCoach.app');
      execFileSync('plutil', ['-lint', join(app, 'Contents', 'Info.plist')]);
      if (own === homedir()) execFileSync('open', [app]);
      else spawnSync(join(app, 'Contents', 'MacOS', 'OpenChessCoach'), { env });
    } else {
      const entry = readFileSync(join(own, '.local', 'share', 'applications', 'openchesscoach.desktop'), 'utf8');
      execFileSync('sh', ['-c', entry.match(/^Exec=(.+)$/m)![1]!], { env: { HOME: own, SHELL: '/bin/bash', PATH: '/usr/bin:/bin' } });
    }
    const second = await running('after opening its icon');
    assert.notEqual(second.id, first.id);
    console.log(`✓ Its icon opened it again without a terminal, in ${((Date.now() - start) / 1000).toFixed(1)} s.`);
    if (!win) {
      const client = await CoachClient.connect(second.url, await pairDevice(second.url, code, 'release check'));
      const { coachProviders } = await client.request('hello', { client: 'release check' });
      await client.close();
      const claude = coachProviders?.find((p) => p.provider === 'claude');
      assert(claude?.available, `The icon did not find a Claude Code that the terminal finds: ${claude?.reason}`);
      console.log('✓ From the icon it finds a Claude Code that only the terminal’s PATH has.');
    } else {
      const windows = execFileSync('powershell.exe', ['-NoProfile', '-Command', '@(Get-Process node, cmd, conhost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }).Count'], { encoding: 'utf8' }).trim();
      assert.equal(windows, '0', 'A console window stayed open');
      const browsers = execFileSync('powershell.exe', ['-NoProfile', '-Command', '@(Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }).Count'], { encoding: 'utf8' }).trim();
      console.log(`  No console window left. Browser windows to see: ${browsers}.`);
    }

    // The day after: the owner logs in, and the system starts what they chose to have started.
    const chosen = async (url: string, on?: boolean) => {
      const client = await CoachClient.connect(url, await pairDevice(url, code, 'release check'));
      if (on !== undefined) await client.request('app.atLogin', { on });
      const { atLogin } = await client.request('pairing.info', {});
      await client.close();
      return atLogin;
    };
    const login = win || mac ? loginFile().replace(homedir(), own) : join(own, '.config', 'autostart', 'openchesscoach.desktop');
    assert.equal(await chosen(second.url), false, 'Starting at login was on before anybody chose it');
    assert.equal(await chosen(second.url, true), true);
    assert(existsSync(login), `Nothing for the system to start at ${login}`);
    process.kill(second.pid);
    while (await runningInstance(data)) await delay(100);
    if (win) execFileSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process '${login.replace(/'/g, "''")}'`]);
    else if (mac) {
      execFileSync('plutil', ['-lint', login]);
      execFileSync('launchctl', ['bootstrap', `gui/${userInfo().uid}`, login]);
    } else execFileSync('sh', ['-c', readFileSync(login, 'utf8').match(/^Exec=(.+)$/m)![1]!], { env: { HOME: own, SHELL: '/bin/bash', PATH: '/usr/bin:/bin' } });
    const atLogin = await running('after logging in');
    // Its launcher has ended by then, and the system must not end the app with it.
    await delay(5000);
    assert.equal((await runningInstance(data))?.id, atLogin.id, 'The app ended with its launcher');
    assert.notEqual(atLogin.id, second.id);
    assert.equal(atLogin.port, second.port, 'A phone would not find it: another port');
    console.log('✓ Logging in started it again, on the same port.');

    // The same line again is the update: it stops the running app and starts the new one.
    await say(win ? 'bash' : true);
    const third = await running('after the update');
    assert.notEqual(third.id, atLogin.id);
    assert.equal(await chosen(third.url), true, 'The update forgot that it starts at login');
    console.log('✓ The same line updated the running app and started it again.');
    if (win) {
      // As a double click does it: this file only calls the installer above, so it is the update once more.
      // Not spawnSync, which would stop the release served above.
      const setup = spawn(join(folder, SETUP), { env, stdio: 'ignore' });
      const code = await Promise.race([new Promise((done) => setup.on('exit', done)), delay(5 * 60_000, 'nothing', { ref: false })]);
      assert.equal(code, 0, `${SETUP} ended with ${code}`);
      assert.notEqual((await running(`after ${SETUP}`)).id, third.id);
      console.log(`✓ ${SETUP} installed over it, and started it.`);
      // What the button in Windows' own list of apps runs.
      const removed = spawnSync(listed()!, { shell: true, env, encoding: 'utf8' });
      assert.equal(removed.status, 0, removed.stderr);
      assert.equal(listed(), undefined, 'Windows still lists the removed app');
      assert(!existsSync(login), 'The system would still start the removed app');
      // Once more, for the line in INSTALL.md to remove.
      await say(true);
      await running('after installing it again');
    }
    await say(true, '', removal);
    if (win) {
      assert(!shortcut().exists, 'Its icon stayed');
    } else {
      const icon = mac ? join(own, 'Applications', 'OpenChessCoach.app') : join(own, '.local', 'share', 'applications', 'openchesscoach.desktop');
      assert(!existsSync(icon), 'Its icon stayed');
    }
    assert.equal(await runningInstance(data), undefined, 'The removed app still runs');
    assert(!existsSync(login), 'The system would still start the removed app');
    assert(existsSync(join(data, 'coach.sqlite')), 'Removal deleted the games');
    // A stopped app holds no file open, which only Windows would mind: the README says to stop it before moving the folder.
    renameSync(data, `${data} moved`);
    renameSync(`${data} moved`, data);
    console.log('✓ The line in INSTALL.md removed it while it was running, with its icon. The games stayed.');
  } finally {
    const left = await runningInstance(data);
    if (left) process.kill(left.pid);
    release.close();
    release.closeAllConnections();
  }
}

const savedUserPath = testWinSystem ? getUserPath() : null;
try {
  const sums = parseShasums(readFileSync(join(dirname(archive), 'SHA256SUMS.txt'), 'utf8'));
  for (const file of [archive, join(dirname(archive), 'install.sh'), join(dirname(archive), 'install.ps1'), join(dirname(archive), SETUP)]) {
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
    // Not `fetch`: it takes up its earlier connection, which the app may have closed while the installer held this process.
    const page = await new Promise<IncomingMessage>((answer, fail) => void get(url, { agent: false }, answer).on('error', fail));
    page.resume();
    assert.equal(page.statusCode, 200, 'Running app became unreachable after refused removal');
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
  if (testWinSystem) {
    // Windows' own search has held the icon at the moment it was to go: it is held here until two seconds after the app's files went.
    spawn('powershell.exe', ['-NoProfile', '-Command',
      "$dirs = { @(Get-ChildItem -LiteralPath $env:OCC_WORK -Directory).Count }; $before = & $dirs; " +
        "$held = [IO.File]::Open((Join-Path ([Environment]::GetFolderPath('Programs')) 'OpenChessCoach.lnk'), 'Open', 'Read', 'Read'); " +
        'while ((& $dirs) -ge $before) { Start-Sleep -Milliseconds 50 }; Start-Sleep 2; $held.Dispose()'],
    { env: { ...process.env, OCC_WORK: work }, stdio: 'ignore' });
    await delay(5_000);
  }
  installer(true);
  await pastedLine();
  console.log('The standalone check passed without system Node.js.');
} finally {
  if (savedUserPath !== null) setUserPath(savedUserPath);
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
