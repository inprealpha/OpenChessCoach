// The one command the owner runs: checks Coach backends (Claude, Codex, Pi, OpenCode), serves the
// app on the LAN, prints a QR code that pairs a phone, and opens the desktop browser already paired.
import { spawn } from 'node:child_process';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { join, resolve } from 'node:path';
import { atLogin } from './at-login.ts';
import { checkClaude } from './claude-check.ts';
import { systemClock } from './clock.ts';
import { CodexCoach } from './coach/codex.ts';
import { OpenCodeCoach } from './coach/opencode.ts';
import { PiCoach } from './coach/pi.ts';
import { RealCoach } from './coach/real.ts';
import { CoachRouter, PROVIDER_LABELS, type FoundCoaches } from './coach/router.ts';
import { checkCodex } from './codex-check.ts';
import { countsReport } from './counts.ts';
import { savingProblem } from './errors.ts';
import { firewallAdvice, isLoopbackHost, systemPromptWarning } from './firewall.ts';
import { pairUrl, qrTerminal } from './network.ts';
import type { NewPosition } from './new-positions.ts';
import { isNewer, LATEST_RELEASE } from './newest.ts';
import { checkOpenCode } from './opencode-check.ts';
import { defaultDataDir } from './paths.ts';
import { checkPi } from './pi-check.ts';
import { appVersion, startCommand, startOptions, webRoot } from './runtime.ts';
import { supportOnError } from './support.ts';
import { claimOrFind, hideConsoles, IN_BACKGROUND, newInstanceKeys, pairingCodeOf, problemPage, runningInstance, startInBackground, stopInstance, terminalEnv, writeInstance, type Instance } from './running.ts';
import { startApp } from './server.ts';
import { chooseStartupCoach } from './settings.ts';
import { ModelDownloader } from './tempting-moves/download.ts';
import { TemptingMovesService } from './tempting-moves/service.ts';
import { usageAddress } from './usage.ts';
import newPositions from '../../../data/new-positions.json' with { type: 'json' };

const COMMAND = startCommand();
const inBackground = process.env[IN_BACKGROUND] === '1';

const HELP = `Usage: ${COMMAND} [options]

Starts OpenChessCoach on this desktop and prints a QR code to pair your phone.

Options:
  --port <n>          Port to serve on (default 8737)
  --host <address>    Interface to bind (default 0.0.0.0, every interface on this desktop)
  --data-dir <path>   Where your games and Player Profile live (default: ${defaultDataDir()})
  --coach <backend>   Choose claude, codex, pi or opencode (saved in Settings)
                      Use off for this session without provider checks or a model download.
                      Omit to use your saved choice. A fresh install starts with the Coach off.
  --no-open           Don't open the desktop browser
  --background        Keep running without this terminal. Start it again to open the app
  --stop              Stop the app that is running
  --counts            Print how much you used the app in the last weeks: numbers only, sent nowhere
  --support           Print a safe support summary
  --version, -v       Show the version
  --help, -h          Show this help
`;

async function main(): Promise<void> {
  const options = startOptions(process.argv.slice(2));
  if (options.do === 'help') {
    process.stdout.write(HELP);
    return;
  }
  if (options.do === 'version') {
    process.stdout.write(`OpenChessCoach ${appVersion()}\n`);
    return;
  }
  if (options.do === 'not-at-login') return atLogin()?.set(false);
  if (options.do === 'counts') {
    const report = countsReport(options.dataDir ?? defaultDataDir());
    if ('text' in report) process.stdout.write(report.text);
    else {
      process.stderr.write(`${report.problem}\n`);
      process.exitCode = 1;
    }
    return;
  }
  if (options.do === 'error') {
    process.stderr.write(`\n✗ ${options.message}\n\n${HELP}\n${supportOnError('invalid-options')}`);
    process.exitCode = 2;
    return;
  }
  const dataDir = options.dataDir ?? defaultDataDir();
  if (options.do === 'stop') return stop(dataDir);

  // One copy per data folder: starting the app again opens the one that is running.
  const running = await runningInstance(dataDir);
  if (running && !running.id) {
    // A version before 1.0 can't be stopped from here. Opening it would pass for an update that worked.
    const problem = `OpenChessCoach ${running.version} is still open, so ${appVersion()} can’t start.\n` +
      'Press Ctrl+C in the terminal where it runs, then start OpenChessCoach again. Your games come with you.';
    process.stderr.write(`\n✗ ${problem}\n`);
    if (options.background === 'icon') openBrowser(problemPage(dataDir, problem));
    process.exitCode = 1;
    return;
  }
  // Not an older one: whoever starts a newer version, by the line that updates the app for example, wants that.
  const replaced = running && isNewer(appVersion(), running.version) && (await stopInstance(running));
  if (running && !replaced) return openAgain(running, options.open);
  if (options.background) return startWithoutTerminal(dataDir, options.background, options.open);
  const folder = await claimOrFind(dataDir);
  if (!folder) throw new Error('Another copy of OpenChessCoach has your games open and doesn’t answer. Restart this desktop, then start the app again.');
  if (folder !== 'claimed') return openAgain(folder, options.open);

  if (inBackground && process.platform === 'win32') hideConsoles();

  const { port, host } = options;
  const lockedOff = options.coach === 'off';
  // Inspect local installations. Never test an account by sending a prompt at startup.
  const { providers, unavailableReasons } = lockedOff ? { providers: {}, unavailableReasons: {} } : await findCoaches();

  const requested = options.coach;
  if (requested && requested !== 'off' && !providers[requested]) {
    process.stderr.write(
      `\n✗ ${unavailableReasons[requested] ?? `${PROVIDER_LABELS[requested]} is not available.`}\n` +
      `To play, learn and review moves without a Coach, start with ${COMMAND} --coach off.\n\n${supportOnError('coach-unavailable')}`,
    );
    process.exitCode = 2;
    return;
  }

  // Stay off until the desktop opens its data folder and reads the Player's choice.
  const coach = new CoachRouter({ providers, initial: 'off', lockedOff, unavailableReasons, find: findCoaches });
  const log = (line: string) => process.stdout.write(`  ${line}\n`);
  const temptingMoves = new TemptingMovesService({
    // Without a Coach too: a rated opponent plays by it.
    local: { downloader: new ModelDownloader({ dir: join(dataDir, 'models'), log }) },
    log,
  });
  // Said before the app starts listening, which is when Windows or macOS asks about Node.js (#31).
  const listenOnLan = !isLoopbackHost(host);
  const warning = listenOnLan ? systemPromptWarning() : undefined;
  if (warning) process.stdout.write(`\n${warning}\n`);
  /** On Linux, the command that lets the Wi-Fi through a firewall that is on: looked for once, printed under each QR code. */
  let firewall: Promise<string | undefined> | undefined;
  const keys = newInstanceKeys();
  const app = await startApp({
    dataDir,
    host,
    port,
    // Another program can have the usual port for good. One the owner asked for by number is not swapped for another.
    ...(options.portGiven ? {} : { otherPorts: Array.from({ length: 9 }, (_, i) => port + 1 + i) }),
    instance: { ...keys, background: inBackground, stop: () => void quit() },
    // The Coach is not among these: the choice in Settings counts the next time.
    atLogin: atLogin(['--data-dir', resolve(dataDir), ...(options.portGiven ? ['--port', String(port)] : []), ...(host === '0.0.0.0' ? [] : ['--host', host])]),
    webRoot: webRoot(),
    verify: false,
    coach,
    clock: systemClock,
    version: appVersion(),
    engine: { depth: 14, multiPv: 5, singleThread: false },
    temptingMoves,
    newPositions: newPositions.positions as unknown as NewPosition[],
    usageAddress: usageAddress(),
    latestRelease: LATEST_RELEASE,
    log,
    onEvent: (event) => {
      // Printed where only the owner looks, never into the file a copy without a terminal writes.
      if (inBackground) return;
      if (event.kind === 'tunnel' && event.tunnel.status === 'running' && event.tunnel.url) {
        const url = pairUrl(event.tunnel.url, app.pairing.code);
        qrTerminal(url).then((qr) => {
          process.stdout.write(`\nAway-from-home address: ${event.tunnel.url}\nScan to pair over the tunnel:\n${qr}\n`);
        });
      }
      if (event.kind === 'pairing-reset') void printQr();
    },
  }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      process.stderr.write(`\n✗ Port ${port} is already in use. Is the coach already running? Otherwise start it with --port <another port>.\n\n${supportOnError('port-in-use')}`);
      process.exit(1);
    }
    throw err;
  });

  const active = chooseStartupCoach(app.db, requested);
  coach.switchProvider(active);
  if (active === 'off') {
    const how = lockedOff ? 'Restart without --coach off to choose a Coach.' : 'Choose a Coach in Settings whenever you like.';
    process.stdout.write(`\nCoach off. Play, Lessons and Engine Reviews work without an account. ${how}\n`);
  } else if (!providers[active]) {
    process.stdout.write(`\nYour saved Coach, ${PROVIDER_LABELS[active]}, is unavailable. Your choice and models are saved.\n` +
      'Play, Lessons and Engine Reviews still work. See Settings to choose another Coach.\n');
  } else {
    process.stdout.write(`\nUsing ${PROVIDER_LABELS[active]} as your Coach.\n` +
      'Coaching may send positions, moves, questions and relevant profile details to your provider and use its limits.\n');
  }

  writeInstance({ ...keys, pid: process.pid, port: app.port, url: app.localUrl, lanUrl: app.lanUrl, version: appVersion(), dataDir });
  // Only once the app is up, in the background.
  temptingMoves.start();

  async function printQr(): Promise<void> {
    const url = pairUrl(app.lanUrl, app.pairing.code);
    process.stdout.write(`\nOpenChessCoach ${appVersion()} is running.\n\n`);
    process.stdout.write(`  Keep this screen, the pairing code and the links private. Run ${COMMAND} --support for a safe summary.\n\n`);
    // Already paired, like the browser this command opens: with --no-open, or when no browser
    // opens, it is the link to copy.
    process.stdout.write(`  On this desktop:  ${pairUrl(app.localUrl, app.pairing.code)}\n`);
    process.stdout.write(`  On your Wi-Fi:    ${app.lanUrl}\n`);
    process.stdout.write(`  Pairing code:     ${app.pairing.code}\n\n`);
    process.stdout.write(`Scan this with your phone (same Wi-Fi) to open the app already paired:\n${await qrTerminal(url)}\n`);
    process.stdout.write(`${url}\n\n`);
    firewall ??= listenOnLan ? firewallAdvice(new URL(app.lanUrl).hostname, app.port) : Promise.resolve(undefined);
    const advice = await firewall;
    if (advice) process.stdout.write(`${advice}\n`);
    if (listenOnLan) {
      process.stdout.write('Phone can’t open it? The page on this desktop offers another way after a couple of minutes,\nand Settings has it under Away from home.\n\n');
    }
    process.stdout.write('Press Ctrl+C to stop.\n\n');
  }
  if (inBackground) log(`OpenChessCoach ${appVersion()} is running: ${app.localUrl}`);
  else await printQr();

  if (options.open) openBrowser(pairUrl(app.localUrl, app.pairing.code));

  async function quit(): Promise<void> {
    process.stdout.write('\nStopping…\n');
    await (coach.port('opencode') as OpenCodeCoach | undefined)?.close();
    await app.close();
    process.exit(0);
  }
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}

/** The Coaches that can answer on this desktop now, and what each of the others needs. */
async function findCoaches(): Promise<FoundCoaches> {
  const [claude, codex, pi, opencode] = await Promise.all([checkClaude(), checkCodex(), checkPi(), checkOpenCode()]);
  return {
    providers: {
      ...(claude.ok ? { claude: new RealCoach({ claudePath: claude.path }) } : {}),
      ...(codex.ok ? { codex: new CodexCoach({ codexPath: codex.path }) } : {}),
      ...(pi.ok ? { pi: new PiCoach() } : {}),
      ...(opencode.ok ? { opencode: new OpenCodeCoach({ opencodePath: opencode.path }) } : {}),
    },
    unavailableReasons: {
      ...(claude.ok ? {} : { claude: claude.message }),
      ...(codex.ok ? {} : { codex: codex.message }),
      ...(pi.ok ? {} : { pi: pi.message }),
      ...(opencode.ok ? {} : { opencode: opencode.message }),
    },
  };
}

function openAgain(running: Instance, open: boolean): void {
  process.stdout.write(`\nOpenChessCoach ${running.version} is already running: ${running.url}\n`);
  if (open) openRunning(running);
}

/** Opens the running app in the desktop's browser, paired. The link holds the pairing code, so it is never printed. */
function openRunning({ url, dataDir }: Instance): void {
  const code = pairingCodeOf(dataDir);
  // Only a terminal somebody types in gets the code: what a program reads here may go into a chat or a log.
  const otherwise = process.stdout.isTTY && code
    ? `  No browser opened. Open ${url} and enter the pairing code ${code}`
    : `  No browser opened. Open OpenChessCoach from its icon, or run ${COMMAND.replace(/ --$/, '')} in a terminal.`;
  openBrowser(code ? pairUrl(url, code) : url, otherwise);
}

async function startWithoutTerminal(dataDir: string, from: 'terminal' | 'icon', open: boolean): Promise<void> {
  // The last --data-dir wins, and a relative one would mean another folder there.
  const args = [...process.argv.slice(2).filter((arg) => !['--background', '--icon', '--no-open'].includes(arg)), '--no-open', '--data-dir', resolve(dataDir)];
  const started = await startInBackground({ dataDir, args, env: from === 'icon' ? await terminalEnv() : process.env });
  if ('problem' in started) {
    process.stderr.write(`\n✗ OpenChessCoach did not start.\n\n${started.problem}\n`);
    const page = from === 'icon' ? problemPage(dataDir, started.problem) : undefined;
    // Not at login, when the owner asked for nothing: the icon says it, once they open the app.
    if (page && open) openBrowser(page);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`\nOpenChessCoach ${started.instance.version} is running: ${started.instance.url}\n` +
    `It keeps running when you close this terminal. Stop it in Settings, or with ${COMMAND} --stop.\n`);
  if (open) openRunning(started.instance);
}

async function stop(dataDir: string): Promise<void> {
  // Node gives each address of "localhost" 250 ms. A busy computer needs more, and the app would seem to be stopped.
  setDefaultAutoSelectFamilyAttemptTimeout(3_000);
  const running = await runningInstance(dataDir);
  if (!running) process.stdout.write('OpenChessCoach is not running.\n');
  else if (await stopInstance(running)) process.stdout.write('OpenChessCoach has stopped.\n');
  else {
    process.stderr.write(`\n✗ OpenChessCoach ${running.version} can’t be stopped from here. Press Ctrl+C in the terminal it was started in.\n`);
    process.exitCode = 1;
  }
}

/** `otherwise` is what to print when no browser opens. */
function openBrowser(url: string, otherwise = `  Open ${url} in your browser.`): void {
  const fallback = () => process.stdout.write(`${otherwise}\n`);
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    fallback();
    return;
  }
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  let printed = false;
  const warnOnce = () => {
    if (printed) return;
    printed = true;
    fallback();
  };
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    // Waits a moment for a browser that can't open, also when nothing else keeps this program running.
    const waited = setTimeout(() => child.unref(), 3000);
    child.on('error', warnOnce);
    child.on('exit', (code) => {
      clearTimeout(waited);
      if (code) warnOnce();
    });
  } catch {
    warnOnce();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✗ ${savingProblem(err) ?? (err instanceof Error ? err.message : String(err))}\n\n${supportOnError('startup-failed')}`);
  process.exit(1);
});
