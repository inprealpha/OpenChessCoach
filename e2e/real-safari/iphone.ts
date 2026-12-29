// The real Mobile Safari in an iPhone simulator, driven from outside the page as a finger does:
// WebDriverAgent (Apple's XCUITest behind HTTP) taps, types, turns the phone and photographs all of
// the screen, Safari's bars and keyboard included. It finds things by their accessible name.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const AGENT = 'http://127.0.0.1:8100';
const AGENT_APP = 'com.facebook.WebDriverAgentRunner.xctrunner';
const SAFARI = 'com.apple.mobilesafari';

export interface Box { x: number; y: number; width: number; height: number }
export interface Thing extends Box { type: string; name: string; value: string }
interface Node { type: string; label?: string | null; name?: string | null; value?: string | null; rect: Box; children?: Node[] }

const simctl = (...args: string[]) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export class IPhone {
  private session = '';
  private shot = 0;
  readonly udid: string;
  readonly pictures: string;
  private constructor(udid: string, pictures: string) {
    this.udid = udid;
    this.pictures = pictures;
  }

  /** Needs the simulator started and WebDriverAgent installed on it, which the workflow does. */
  static async start(udid: string, pictures: string): Promise<IPhone> {
    mkdirSync(pictures, { recursive: true });
    const phone = new IPhone(udid, pictures);
    simctl('launch', '--terminate-running-process', udid, AGENT_APP);
    const until = Date.now() + 120_000;
    for (;;) {
      try {
        await phone.ask('GET', '/status');
        break;
      } catch (error) {
        if (Date.now() > until) throw new Error('WebDriverAgent never answered', { cause: error });
        await sleep(1000);
      }
    }
    const opened = await phone.ask<{ sessionId: string }>('POST', '/session', { capabilities: { alwaysMatch: { shouldWaitForQuiescence: false } } });
    phone.session = `/session/${opened.sessionId}`;
    await phone.ask('POST', `${phone.session}/appium/settings`, { settings: { animationCoolOffTimeout: 0, waitForIdleTimeout: 0 } });
    return phone;
  }

  private async ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    const answer = await fetch(AGENT + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(90_000) });
    const { value } = await answer.json() as { value: T & { error?: string; message?: string } };
    if (!answer.ok || value?.error) throw new Error(`${path.replace(this.session, '')}: ${value?.error} ${String(value?.message).slice(0, 200)}`);
    return value;
  }
  private in<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.ask<T>(method, this.session + path, body);
  }

  /** Never print the address: it can hold the pairing code. */
  open(url: string): void {
    // A simulator that has only just started answers too late now and then.
    for (let i = 0; i < 6; i++) {
      try {
        simctl('openurl', this.udid, url);
        return;
      } catch {
        execFileSync('sleep', ['5']);
      }
    }
    throw new Error('Safari didn’t open the address');
  }

  /** Everything on the screen, Safari's own controls included. */
  async things(): Promise<Thing[]> {
    const all: Thing[] = [];
    const walk = (n: Node) => {
      all.push({ ...n.rect, type: n.type, name: n.label ?? n.name ?? '', value: n.value ?? '' });
      n.children?.forEach(walk);
    };
    // Asking what is visible costs seconds in which the page stands still, long enough for the app to
    // believe its desktop has gone. So a thing counts as on show when its middle is on the screen.
    walk(await this.in<Node>('GET', '/source?format=json&excluded_attributes=visible,accessible,enabled,focused'));
    return all;
  }

  async find(name: string | RegExp, { type, timeout = 20_000 }: { type?: string; timeout?: number } = {}): Promise<Thing> {
    const until = Date.now() + timeout;
    for (;;) {
      const things = await this.things().catch(() => []);
      const same = things.filter((t) => (typeof name === 'string' ? t.name === name : name.test(t.name)) && (!type || t.type === type) && t.width > 0 && t.height > 0);
      const screen = things[0]!;
      const found = same.find((t) => t.y + t.height / 2 > 0 && t.y + t.height / 2 < screen.height && t.x + t.width / 2 > 0 && t.x + t.width / 2 < screen.width) ?? same[0];
      if (found) return found;
      if (Date.now() > until) throw new Error(`Nothing is called ${String(name)}. On the screen: ${[...new Set(things.map((t) => t.name).filter(Boolean))].join(' | ').slice(0, 1500)}`);
      await sleep(300);
    }
  }
  async has(name: string | RegExp, timeout = 0): Promise<boolean> {
    return this.find(name, { timeout }).then(() => true, () => false);
  }

  async tapAt(x: number, y: number): Promise<void> {
    await this.in('POST', '/wda/tap', { x, y });
  }
  async tap(name: string | RegExp, options?: { type?: string; timeout?: number }): Promise<void> {
    const t = await this.find(name, options);
    await this.tapAt(t.x + t.width / 2, t.y + t.height / 2);
  }
  /** In Safari's share sheet, once it stands still. On a large phone it reports its rows from its own corner. */
  async tapInShareSheet(name: string): Promise<void> {
    for (let y = NaN; ; await sleep(700)) {
      const [row, sheet, top] = [await this.find(name), await this.find('ActivityListView'), await this.find(/./, { type: 'NavigationBar' })];
      if (row.y + sheet.y === y) return this.tapAt(row.x + row.width / 2 + sheet.x - top.x, row.y + row.height / 2 + sheet.y - top.y);
      y = row.y + sheet.y;
    }
  }
  /** A square is a button like "e2, white pawn". */
  square(name: string): Promise<Thing> {
    return this.find(new RegExp(`^${name}, `));
  }
  async tapMove(uci: string): Promise<void> {
    for (const s of [uci.slice(0, 2), uci.slice(2, 4)]) {
      const at = await this.square(s);
      await this.tapAt(at.x + at.width / 2, at.y + at.height / 2);
    }
  }
  async dragMove(uci: string): Promise<void> {
    const [a, b] = [await this.square(uci.slice(0, 2)), await this.square(uci.slice(2, 4))];
    await this.drag(a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2);
  }
  /** A finger that goes down, moves at once and lets go. */
  async drag(fromX: number, fromY: number, toX: number, toY: number, ms = 350): Promise<void> {
    await this.in('POST', '/actions', { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [
      { type: 'pointerMove', duration: 0, x: Math.round(fromX), y: Math.round(fromY) },
      { type: 'pointerDown', button: 0 },
      { type: 'pointerMove', duration: ms, x: Math.round(toX), y: Math.round(toY) },
      { type: 'pointerUp', button: 0 },
    ] }] });
  }
  /** What each finger does, all at once. */
  async fingers(...fingers: { type: string; duration?: number; x?: number; y?: number; button?: number }[][]): Promise<void> {
    await this.in('POST', '/actions', { actions: fingers.map((actions, i) => ({ type: 'pointer', id: `finger${i}`, parameters: { pointerType: 'touch' }, actions })) });
  }
  /** From the very edge, as one touch of XCTest's: Safari takes only that for its own swipe back. */
  async edge(right: number, y: number): Promise<void> {
    await this.in('POST', '/wda/dragfromtoforduration', { fromX: 0, fromY: y, toX: right, toY: y, duration: 0.05 });
  }
  async lock(): Promise<void> {
    await this.in('POST', '/wda/lock');
  }
  async unlock(): Promise<void> {
    await this.in('POST', '/wda/unlock');
  }
  async hold(x: number, y: number, ms: number): Promise<void> {
    await this.in('POST', '/wda/touchAndHold', { x, y, duration: ms / 1000 });
  }
  /** Two quick taps on the same place. */
  async tapTwice(x: number, y: number): Promise<void> {
    await this.in('POST', '/wda/doubleTap', { x, y });
  }
  async type(text: string): Promise<void> {
    await this.in('POST', '/wda/keys', { value: [...text] });
  }
  async turn(to: 'PORTRAIT' | 'LANDSCAPE'): Promise<void> {
    // A simulator that has only just started now and then can't turn yet.
    await this.in('POST', '/orientation', { orientation: to }).catch(async () => {
      await sleep(3000);
      await this.in('POST', '/orientation', { orientation: to });
    });
    await sleep(1500);
  }
  async home(): Promise<void> {
    await this.ask('POST', '/wda/homescreen');
    await sleep(1000);
  }
  async back(app = SAFARI): Promise<void> {
    await this.in('POST', '/wda/apps/activate', { bundleId: app });
    await sleep(1000);
  }

  /** As a swipe up in the app switcher does. Fails when it isn't running, so that nothing is taken for freshly started. */
  quit(app = SAFARI): void {
    simctl('terminate', this.udid, app);
  }

  /** A film of the screen while `act` runs, to go through frame by frame. */
  async film(name: string, act: () => Promise<void>): Promise<void> {
    const file = join(this.pictures, `${String(++this.shot).padStart(2, '0')}-${name}.mp4`);
    const camera = spawn('xcrun', ['simctl', 'io', this.udid, 'recordVideo', '--codec=h264', '--force', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    await once(camera.stderr, 'data');
    try {
      await act();
      await sleep(800);
    } finally {
      const done = once(camera, 'exit');
      camera.kill('SIGINT');
      await done;
    }
  }

  async picture(name: string): Promise<void> {
    const file = join(this.pictures, `${String(++this.shot).padStart(2, '0')}-${name}.png`);
    simctl('io', this.udid, 'screenshot', file);
  }
  /** What the screen holds, in words, beside its picture. */
  async write(name: string): Promise<void> {
    await this.picture(name);
    const lines = (await this.things()).filter((t) => t.name || t.value).map((t) => `${t.type} [${[t.x, t.y, t.width, t.height].map(Math.round).join(' ')}] ${t.name}${t.value && t.value !== t.name ? ` = ${t.value}` : ''}`);
    writeFileSync(join(this.pictures, `${String(this.shot).padStart(2, '0')}-${name}.txt`), lines.join('\n'));
  }
}
