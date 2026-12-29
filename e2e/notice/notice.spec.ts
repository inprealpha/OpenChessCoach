// Feature map: New games by themselves. A Player who linked an account finds the games they finished
// there on the main menu, without a tap, with how many moments are worth another try (#192).
import { setTimeout as wait } from 'node:timers/promises';
import { chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { updateProfile } from '../../packages/backend/src/profile.ts';
import { expect, test, type AppFixture } from '../fixtures/app.ts';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const HOUR = 3_600_000;

interface Played {
  id: string;
  at: number;
  opponent: string;
  black?: boolean;
  moves: string;
  result: string;
}

const GAMES: Played[] = [
  // The queen goes where a pawn, then a queen, takes it: two moments worth another try.
  { id: 'queen001', at: NOW - 5 * HOUR, opponent: 'marta_k', moves: '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5', result: '0-1' },
  { id: 'quiet001', at: NOW - 4 * HOUR, opponent: 'an_opponent_with_a_long_name', black: true, moves: '1. c4 c5 2. Nc3 Nc6 3. Nf3 Nf6', result: '1/2-1/2' },
];
const LATER: Played = { id: 'later001', at: NOW - HOUR, opponent: 'newest_rival', moves: '1. d4 d5 2. c4 e6', result: '1-0' };

/** A Lichess that takes two seconds to answer, unless told otherwise, as a slow evening does. */
class Site {
  games = [...GAMES];
  asked = 0;
  status = 200;
  takes = 2000;
  /** The Player is in a game at this moment. */
  playing = false;
  fetch: typeof fetch = async (input, init) => {
    this.asked++;
    // Stops when told to, as a real request does: one left running by a desktop that has closed
    // would hold up the next test, whose desktop shares this process.
    await wait(this.takes, undefined, init?.signal ? { signal: init.signal } : {});
    if (this.status !== 200) return new Response('', { status: this.status });
    if (String(input).includes('/api/user/')) return new Response(JSON.stringify({ id: 'owner', username: 'Owner', perfs: { rapid: { games: 40, rating: 1500 } } }));
    const since = Number(new URL(String(input)).searchParams.get('since') ?? 0);
    const now = { ...line({ ...LATER, id: 'playing1', at: NOW }), status: 'started' };
    now.pgn = now.pgn.replace(/1-0/g, '*').replace('[Termination', '[TimeControl "600+0"]\n[Termination');
    return new Response([...this.games.filter((g) => g.at >= since).map(line), ...(this.playing ? [now] : [])].map((g) => JSON.stringify(g)).join('\n'));
  };
}

function line({ id, at, opponent, black, moves, result }: Played) {
  const [date, time] = new Date(at).toISOString().split('T') as [string, string];
  const [white, dark] = black ? [opponent, 'Owner'] : ['Owner', opponent];
  const pgn = `[Site "https://lichess.org/${id}"]\n[White "${white}"]\n[Black "${dark}"]\n[Result "${result}"]\n[UTCDate "${date.replaceAll('-', '.')}"]\n[UTCTime "${time.slice(0, 8)}"]\n[Termination "Normal"]\n\n${moves} ${result}\n`;
  return { id, status: 'resign', variant: 'standard', createdAt: at, pgn };
}

let site: Site;
test.beforeEach(() => void (site = new Site()));
// The fixture reads its options before the hook above, so the site is looked up when asked.
test.use({ appOptions: { fetch: ((input, init) => site.fetch(input, init)) as typeof fetch } });

function link(app: AppFixture): void {
  updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1500, pool: 'rapid' } });
}

async function open(page: Page, app: AppFixture): Promise<void> {
  await page.goto(`${app.url}/#pair=${app.code}`);
}

/** Leaves the page for another app and comes back to it. */
async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

/** The page is hidden for 20 minutes, long enough to play a game; `show('visible')` comes back to it. */
async function leaveFor20Minutes(page: Page, app: AppFixture): Promise<(state: string) => Promise<void>> {
  app.clock.advance(20 * 60_000);
  const show = (state: string) => page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await show('hidden');
  await page.evaluate(() => {
    const { now } = Date;
    Date.now = () => now() + 20 * 60_000;
  });
  return show;
}


const mac = process.platform === 'darwin';
const out = resolve('e2e/notice/out');
const sh = (file: string, ...args: string[]) => { try { return execFileSync(file, args, { encoding: 'utf8', timeout: 40_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `FAILED ${(e as { stderr?: string }).stderr ?? String(e)}`; } };
const ps = (s: string) => sh('powershell.exe', '-NoProfile', '-Command', s);
let n = 0;
function screen(name: string): void {
  const file = join(out, `${process.env.CHANNEL}-${++n}-${name}.${mac ? 'jpg' : 'jpg'}`);
  if (process.env.EXE) return;
  if (mac) { sh('screencapture', '-x', '-t', 'jpg', file); sh('sips', '-Z', '1400', '-s', 'formatOptions', '60', file); }
  else console.log(ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $i.Save('${file}',[System.Drawing.Imaging.ImageFormat]::Jpeg)`));
}
/** What the Mac's own notices say and offer. */
const NOTICES = `tell application "System Events" to tell (first process whose name contains "Notification")
  set said to {}
  repeat with w in windows
    repeat with e in (entire contents of w)
      try
        set end of said to (role of e) & "|" & (description of e) & "|" & (value of e as text)
      end try
    end repeat
  end repeat
  return said
end tell`;

test('the real notice', async ({ app }) => {
  mkdirSync(out, { recursive: true });
  site.takes = 0;
  site.games = [GAMES[0]!];
  link(app);
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'notice-')), { ...(process.env.EXE ? { executablePath: process.env.EXE, chromiumSandbox: false } : { channel: process.env.CHANNEL! }), headless: false, viewport: null, ignoreDefaultArgs: ['--enable-automation', '--disable-component-extensions-with-background-pages'], args: ['--window-size=1100,760', '--window-position=20,40'] });
  try {
    const page = context.pages()[0]!;
    console.log('browser', context.browser()?.version(), await page.evaluate(() => navigator.userAgent));
    await page.clock.install();
    await open(page, app);
    const ask = page.getByRole('region', { name: 'Hear from the app after a loss?' });
    await expect(ask).toBeVisible();
    await ask.scrollIntoViewIfNeeded();
    // The browser's own question, not answered by anybody yet.
    await ask.getByRole('button', { name: 'Yes, tell me' }).click();
    await ask.evaluate((e) => e.scrollIntoView({ block: 'end' }));
    for (let i = 0; i < 2; i++) {
      await wait(i === 0 ? 700 : 2500);
      console.log('asked', i, await page.evaluate(() => Notification.permission), JSON.stringify(await ask.innerText().catch(() => 'gone')));
      screen(`question-${i}`);
    }
    await context.grantPermissions(['notifications'], { origin: app.url });
    await wait(1500);
    console.log('allowed later', await page.getByText('Keep a tab of the app open.').isVisible());
    if (await ask.isVisible()) await ask.getByRole('button', { name: 'Yes, tell me' }).click();
    await expect(page.getByText('Keep a tab of the app open.')).toBeVisible();
    console.log('permission', await page.evaluate(() => Notification.permission));
    screen('said-yes');
    await page.evaluate(() => {
      const Real = Notification;
      const events: string[] = [];
      class Heard extends Real {
        constructor(title: string, options?: NotificationOptions) {
          super(title, options);
          for (const kind of ['show', 'error', 'close', 'click']) this.addEventListener(kind, () => events.push(`${kind} ${title}`));
        }
      }
      Object.assign(window, { Notification: Heard, events });
    });
    const events = () => page.evaluate(() => (window as unknown as { events: string[] }).events);
    const other = await context.newPage();
    await other.goto('data:text/html,<title>Something else</title><h1>Another page, as when somebody is busy elsewhere</h1>');
    await leaveFor20Minutes(page, app);
    const look = async () => {
      app.clock.advance(2 * 60_000);
      const before = site.asked;
      await page.clock.runFor(2 * 60_000);
      await expect.poll(() => site.asked).toBeGreaterThan(before);
      await wait(300);
    };
    await look();
    await look();
    site.games.push({ ...GAMES[0]!, id: 'second01', at: NOW - HOUR });
    for (let i = 0; i < 40 && (await events()).length === 0; i++) { await look(); }
    console.log('events', await events());
    await wait(1500);
    screen('notice');
    if (mac) {
      console.log('notices', sh('osascript', '-e', NOTICES));
      // macOS asks once whether the browser may show notices at all.
      console.log('allow', sh('osascript', '-e', `tell application "System Events" to tell (first process whose name contains "Notification")
        repeat with w in windows
          repeat with e in (entire contents of w)
            try
              repeat with a in actions of e
                if description of a contains "Allow" or name of a contains "Allow" then
                  perform a
                  return "allowed"
                end if
              end repeat
            end try
          end repeat
        end repeat
        return "no question"
      end tell`));
      await wait(1500);
      screen('after-allow');
    }
    // The same words and icon once more, now that the system has been asked.
    await page.evaluate(() => { const T = (window as unknown as { Notification: typeof Notification }).Notification; const x = new T('You lost to marta_k', { body: 'One move cost you most. Have another go at it.', icon: '/icon-192.png', tag: 'loss-2' }); x.onclick = () => { window.focus(); location.hash = '#/second-chances'; x.close(); }; });
    await wait(1500);
    console.log('events', await events());
    screen('notice-again');
    if (mac) console.log('notices', sh('osascript', '-e', NOTICES));
    if (!mac && process.env.CHANNEL === 'chrome') {
      console.log('centre', ps(`Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,int f,int e);' -Name K -Namespace W; [W.K]::keybd_event(0x5B,0,0,0); [W.K]::keybd_event(0x4E,0,0,0); [W.K]::keybd_event(0x4E,0,2,0); [W.K]::keybd_event(0x5B,0,2,0)`));
      await wait(3000);
      screen('centre');
    }
    // A person's click on it.
    if (mac) {
      console.log('click', sh('osascript', '-e', `tell application "System Events" to tell (first process whose name contains "Notification")
        repeat with e in (entire contents of window 1)
          try
            if (description of e contains "marta_k") or (value of e as text contains "marta_k") then
              perform action "AXPress" of e
              return "pressed " & (role of e)
            end if
          end try
        end repeat
        return "not found"
      end tell`));
    } else {
      console.log('click', ps(`Add-Type -AssemblyName System.Windows.Forms; Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name M -Namespace W; $s=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; [System.Windows.Forms.Cursor]::Position=New-Object System.Drawing.Point ($s.Right-200),${process.env.CHANNEL === 'chrome' ? '(280)' : '($s.Bottom-50)'}; Start-Sleep -Milliseconds 400; [W.M]::mouse_event(2,0,0,0,0); [W.M]::mouse_event(4,0,0,0,0)`));
    }
    await wait(2500);
    console.log('events', await events(), new URL(page.url()).hash);
    screen('after-click');
  } finally {
    await context.close();
  }
});
