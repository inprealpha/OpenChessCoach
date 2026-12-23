// The one command the owner runs (ADR 0001): checks Coach backends (Claude, Codex, Pi, OpenCode), serves the
// app on the LAN, prints a QR code that pairs a phone, and opens the desktop browser already paired.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CoachProvider } from '@chess-coach/shared/protocol';
import { checkClaude } from './claude-check.ts';
import { systemClock } from './clock.ts';
import { CodexCoach } from './coach/codex.ts';
import { OpenCodeCoach } from './coach/opencode.ts';
import { PiCoach } from './coach/pi.ts';
import type { CoachPort } from './coach/port.ts';
import { RealCoach } from './coach/real.ts';
import { CoachRouter, PROVIDER_LABELS } from './coach/router.ts';
import { checkCodex } from './codex-check.ts';
import { countsReport } from './counts.ts';
import { firewallAdvice, isLoopbackHost, systemPromptWarning } from './firewall.ts';
import { pairUrl, qrTerminal } from './network.ts';
import { checkOpenCode } from './opencode-check.ts';
import { defaultDataDir } from './paths.ts';
import { checkPi } from './pi-check.ts';
import { appVersion, startCommand, startOptions, webRoot } from './runtime.ts';
import { supportOnError } from './support.ts';
import { startApp } from './server.ts';
import { chooseStartupCoach } from './settings.ts';
import { ModelDownloader } from './tempting-moves/download.ts';
import { TemptingMovesService } from './tempting-moves/service.ts';
import { usageAddress } from './usage.ts';

const COMMAND = startCommand();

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
  --counts            Print how much you used the app in the last weeks: numbers only, sent nowhere
  --support           Print a safe support summary (add --coach to name your choice)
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
  const { port, host } = options;
  const dataDir = options.dataDir ?? defaultDataDir();

  const providers: Partial<Record<CoachProvider, CoachPort>> = {};
  const unavailableReasons: Partial<Record<CoachProvider, string>> = {};
  let openCodeCoach: OpenCodeCoach | undefined;
  const lockedOff = options.coach === 'off';
  if (!lockedOff) {
    // Inspect local installations. Never test an account by sending a prompt at startup.
    const [claude, codex, pi, opencode] = await Promise.all([checkClaude(), checkCodex(), checkPi(), checkOpenCode()]);
    if (claude.ok) providers.claude = new RealCoach({ claudePath: claude.path });
    else unavailableReasons.claude = claude.message;
    if (codex.ok) providers.codex = new CodexCoach({ codexPath: codex.path });
    else unavailableReasons.codex = codex.message;
    if (pi.ok) providers.pi = new PiCoach();
    else unavailableReasons.pi = pi.message;
    if (opencode.ok) {
      openCodeCoach = new OpenCodeCoach({ opencodePath: opencode.path });
      providers.opencode = openCodeCoach;
    } else unavailableReasons.opencode = opencode.message;
  }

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
  const coach = new CoachRouter({ providers, initial: 'off', lockedOff, unavailableReasons });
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
  const app = await startApp({
    dataDir,
    host,
    port,
    webRoot: webRoot(),
    verify: false,
    coach,
    clock: systemClock,
    version: appVersion(),
    engine: { depth: 14, multiPv: 5, singleThread: false },
    temptingMoves,
    usageAddress: usageAddress(),
    log,
    onEvent: (event) => {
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
    process.stdout.write(`\nUsing ${PROVIDER_LABELS[active]} as the Coach backend.\n` +
      'Coaching may send positions, moves, questions and relevant profile details to your provider and use its limits.\n');
  }

  writeFileSync(
    join(dataDir, 'instance.json'),
    JSON.stringify({ pid: process.pid, port: app.port, url: app.localUrl, lanUrl: app.lanUrl, version: appVersion(), dataDir }, null, 2),
  );
  // Only once the app is up: the download waits a little more, then runs in the background.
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
  await printQr();

  if (options.open) openBrowser(pairUrl(app.localUrl, app.pairing.code));

  const stop = async () => {
    process.stdout.write('\nStopping…\n');
    await openCodeCoach?.close();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

function openBrowser(url: string): void {
  const fallback = () => process.stdout.write(`  Open ${url} in your browser.\n`);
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
    child.on('error', warnOnce);
    child.on('exit', (code) => {
      if (code) warnOnce();
    });
    child.unref();
  } catch {
    warnOnce();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✗ ${err instanceof Error ? err.message : String(err)}\n\n${supportOnError('startup-failed')}`);
  process.exit(1);
});
