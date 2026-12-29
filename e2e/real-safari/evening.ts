// An evening on an iPhone, in the real Safari. Run it by hand: Actions, Real Safari.
//   node e2e/real-safari/evening.ts <simulator udid> <folder for pictures> [parts]
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startVerifyInstance, type VerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import { IPhone } from './iphone.ts';

const [udid, folder, only] = process.argv.slice(2);
if (!udid || !folder) throw new Error('Usage: node e2e/real-safari/evening.ts <udid> <folder> [part,part]');
const wifi = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address;

const count = (app: VerifyInstance, table: string) => (app.app.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

/** The pieces on the board as a FEN writes them, read from the names of the squares. */
async function placement(phone: IPhone): Promise<string> {
  const on = new Map((await phone.things()).map((t) => /^([a-h][1-8]), (white|black) (\w+)/.exec(t.name)).filter((m) => m !== null).map((m) => [m[1]!, m]));
  return [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [...'abcdefgh'].map((file) => {
    const piece = on.get(`${file}${rank}`);
    if (!piece) return '1';
    const letter = piece[3] === 'knight' ? 'n' : piece[3]![0]!;
    return piece[2] === 'white' ? letter.toUpperCase() : letter;
  }).join('').replace(/1+/g, (gap) => String(gap.length))).join('/');
}
const anyMove = (board: string, side: 'w' | 'b') => legalMoves(`${board} ${side} - - 0 1`)[0]!;

async function landed(phone: IPhone, uci: string): Promise<void> {
  const { name } = await phone.square(uci.slice(2, 4));
  if (!/white|black/.test(name) || !/empty/.test((await phone.square(uci.slice(0, 2))).name)) throw new Error(`${uci} never reached the board: ${name}`);
}

/** Types a question to the Coach with the phone's own keyboard. */
async function ask(phone: IPhone, opens = true): Promise<void> {
  if (opens) await phone.tap(/^Ask why/);
  await sleep(1500);
  await phone.write('question');
  const box = await phone.find(/./, { type: 'TextField' }).catch(() => phone.find(/./, { type: 'TextView' }));
  await phone.tapAt(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(1500);
  await phone.write('keyboard');
  await phone.type('Why not something else?');
  await phone.write('typed');
  await phone.type('\n');
  await sleep(3000);
  await phone.write('answer');
}

/** Long enough for the whole app to be on the phone. */
const KEEPS_ITSELF = 90_000;

type Part = (phone: IPhone, app: VerifyInstance, url: string) => Promise<void>;
const parts: Record<string, Part> = {
  async menu(phone) {
    await phone.write('menu');
    await phone.turn('LANDSCAPE');
    await phone.write('menu-sideways');
    await phone.turn('PORTRAIT');
    await phone.picture('menu-again');
  },
  async board(phone, _app, url) {
    phone.open(`${url}/#/board`);
    await phone.square('e2');
    await phone.write('board');
    // From the very edge of the screen, where Safari listens for its own swipe back.
    for (const [i, move] of ['a2a4', 'b7b5', 'a4b5', 'b8c6', 'h2h4', 'g7g5', 'h4g5'].entries()) {
      if (i % 2) await phone.tapMove(move);
      else await phone.dragMove(move);
      await sleep(1200);
      await landed(phone, move);
    }
    await phone.write('seven-moves');
    await phone.tap('Coach', { type: 'Button' });
    await phone.write('coach');
    await ask(phone, false);
    await phone.turn('LANDSCAPE');
    await phone.write('sideways');
    await phone.turn('PORTRAIT');
  },
  async game(phone, _app, url) {
    phone.open(`${url}/#/engine-game`);
    await phone.find('Start the Engine Game');
    await phone.write('new-game');
    await phone.tap('Start the Engine Game');
    await phone.find(/Your move/);
    await phone.dragMove('e2e4');
    await phone.picture('dragged');
    await sleep(6000);
    await landed(phone, 'e2e4');
    await phone.write('answered');
    await phone.dragMove('g1f3');
    await sleep(6000);
    await phone.write('second-move');
    await phone.turn('LANDSCAPE');
    await phone.write('sideways');
    await phone.turn('PORTRAIT');
    await phone.tap('Game options');
    await phone.write('options');
    await phone.tap('Resign');
    await phone.tap('Yes, resign');
    await phone.find('Review this game');
    await phone.write('over');
  },
  async chances(phone, app, url) {
    for (const until = Date.now() + 60_000; Date.now() < until && !count(app, 'game_scans');) await sleep(500);
    phone.open(`${url}/#/second-chances`);
    await phone.square('e2');
    await phone.write('position');
    const at = await placement(phone);
    const row = (app.app.db.prepare('SELECT position, data FROM second_chances').all() as { position: string; data: string }[]).find((r) => r.position.startsWith(at));
    if (!row) throw new Error(`No second chance has the position ${at}`);
    const mistake = JSON.parse(row.data) as { uci: string; candidates: { uci: string }[] };
    await phone.dragMove(mistake.uci);
    await phone.find(`Show ${row.position.split(' ')[1] === 'w' ? 'Black' : 'White'}’s move`);
    await phone.write('what-will-they-do');
    await phone.tapMove(anyMove(await placement(phone), row.position.split(' ')[1] === 'w' ? 'b' : 'w'));
    await phone.find('Try again');
    await phone.write('failed-move');
    await phone.tap('Try again');
    await sleep(1000);
    await phone.tapMove(mistake.candidates[0]!.uci);
    await phone.find(/^Next/);
    await phone.write('works');
    await ask(phone);
  },
  async review(phone, _app, url) {
    phone.open(`${url}/#/review/1`);
    await phone.find('Start the Review', { timeout: 60_000 });
    await phone.write('summary');
    await phone.tap('Start the Review');
    await phone.find(/^Try Ng5/, { timeout: 90_000 });
    await phone.write('moment');
    await phone.tap(/^Try Ng5/);
    await sleep(3000);
    await phone.write('tried');
    await ask(phone);
    await phone.turn('LANDSCAPE');
    await phone.write('sideways');
    await phone.turn('PORTRAIT');
    await phone.write('upright-again');
  },
  async lesson(phone, _app, url) {
    phone.open(`${url}/#/lessons`);
    await phone.find(/Caro-Kann/);
    await phone.write('lessons');
    phone.open(`${url}/#/lesson/caro-kann`);
    await phone.find('Start the Lesson');
    await phone.write('intro');
    await phone.tap('Start the Lesson');
    await phone.square('e2');
    await phone.write('first-decision');
    const box = await phone.find(/./, { type: 'TextView', timeout: 3000 }).catch(() => null);
    if (box) {
      await phone.tapAt(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(1500);
      await phone.write('keyboard');
      await phone.type('It takes the center.');
      await phone.picture('typed');
    }
    await phone.tapMove('c7c6');
    await sleep(4000);
    await phone.write('played');
  },
  async screens(phone, _app, url) {
    // Not Settings: it shows the pairing code, and anybody can open these pictures.
    for (const where of ['games', 'games/import', 'puzzles', 'profile']) {
      phone.open(`${url}/#/${where}`);
      await sleep(3000);
      await phone.write(where.replace('/', '-'));
    }
    // Somebody types a user name: does Safari zoom in on the box, or hide it under the keyboard?
    phone.open(`${url}/#/games/import`);
    await sleep(1500);
    await phone.tap(/^Username/, { type: 'TextField' });
    await sleep(1500);
    await phone.write('username-keyboard');
  },
  async away(phone, _app, url) {
    phone.open(`${url}/#/engine-game`);
    await phone.tap('Start the Engine Game');
    await phone.find(/Your move/);
    await phone.tapMove('e2e4');
    await sleep(5000);
    await phone.home();
    await phone.picture('home');
    await sleep(5 * 60_000);
    await phone.back();
    await phone.write('back-after-five-minutes');
    await sleep(3000);
    await phone.dragMove('g1f3');
    await sleep(6000);
    await landed(phone, 'g1f3');
    await phone.write('plays-on');
  },
  // What only a film shows: what Safari adds to a tap, a page that turns white for a moment, bars that jump.
  async motion(phone, _app, url) {
    const middle = (t: { x: number; y: number; width: number; height: number }): [number, number] => [t.x + t.width / 2, t.y + t.height / 2];
    const { width, height } = (await phone.things())[0]!;
    const swipe = async (from: number, to: number) => {
      await phone.drag(width * 0.6, height * from, width * 0.6, height * to, 250);
      await sleep(900);
    };
    await phone.film('menu-and-back', async () => {
      const [row, second] = [middle(await phone.find(/^Lessons/)), middle(await phone.find(/^Puzzles/))];
      await phone.hold(...row, 700);
      await sleep(1500);
      await swipe(0.75, 0.3);
      await swipe(0.75, 0.3);
      await swipe(0.3, 0.75);
      // From the left edge, Safari's own way back.
      await phone.drag(2, height / 2, width * 0.8, height / 2, 300);
      await sleep(1500);
      await phone.tapAt(...second);
      await sleep(2000);
    });
    await phone.film('screens', async () => {
      const back = async () => { await phone.drag(2, height / 2, width * 0.8, height / 2, 300); await sleep(1800); };
      for (const row of ['Choose your move', /^Your games/, /^Puzzles/, /^Lessons/]) {
        phone.open(`${url}/#/`);
        await sleep(1500);
        await phone.tap(row);
        await sleep(2000);
        await back();
      }
    });
    phone.open(`${url}/#/board`);
    const [e2, e4, e7, e5] = [middle(await phone.square('e2')), middle(await phone.square('e4')), middle(await phone.square('e7')), middle(await phone.square('e5'))];
    await phone.film('board', async () => {
      for (const at of [e2, e4]) await phone.tapAt(...at);
      await sleep(1200);
      await phone.drag(...e7, ...e5);
      await sleep(1200);
      const step = middle(await phone.find(/^Previous move/));
      await phone.tapTwice(...step);
      await sleep(1000);
      await phone.hold(...step, 600);
      await sleep(1000);
      await phone.tapTwice(...middle(await phone.find(/^Next move/)));
      await sleep(1000);
    });
    phone.open(`${url}/#/lesson/caro-kann`);
    await phone.find('Start the Lesson');
    await phone.film('page-turned', async () => {
      await swipe(0.75, 0.3);
      await phone.turn('LANDSCAPE');
      await phone.turn('PORTRAIT');
      await swipe(0.3, 0.75);
      await swipe(0.3, 0.75);
      await phone.tap('Start the Lesson');
      await sleep(1500);
    });
    phone.open(`${url}/#/games`);
    const game = middle(await phone.find(/^Review: /));
    await phone.film('review', async () => {
      await phone.tapAt(...game);
      await phone.tap('Start the Review', { timeout: 60_000 });
      await sleep(2000);
      await phone.tap(/^Ask why/);
      await sleep(1500);
      const box = await phone.find(/./, { type: 'TextField' }).catch(() => phone.find(/./, { type: 'TextView' }));
      await phone.tapAt(...middle(box));
      await sleep(1500);
      await phone.type('Why?\n');
      await sleep(3000);
    });
  },
  async icon(phone, app) {
    await phone.write('safari');
    await phone.tap('More');
    await sleep(1500);
    await phone.write('more');
    await phone.tap(/^Share/);
    await sleep(2500);
    await phone.write('share-sheet');
    if (await phone.has('View More')) await phone.tapInShareSheet('View More');
    await sleep(1500);
    await phone.write('view-more');
    for (let i = 0; i < 3 && !(await phone.has('Add to Home Screen')); i++) {
      const screen = (await phone.things())[0]!;
      await phone.drag(screen.width / 2, screen.height * 0.85, screen.width / 2, screen.height * 0.3);
      await sleep(1200);
    }
    await phone.tapInShareSheet('Add to Home Screen');
    await sleep(2500);
    await phone.write('add');
    await phone.tap('Add', { type: 'Button' });
    await sleep(3000);
    await phone.home();
    await phone.write('home-screen');
    await phone.tap('Chess Coach', { type: 'Icon' });
    await sleep(6000);
    await phone.find('Pair this device', { timeout: 60_000 });
    await phone.write('opened-from-the-icon');
    // No picture until the code is gone from the screen.
    await phone.tap('Pairing code', { type: 'TextField' });
    await sleep(1500);
    await phone.type(`${app.code}\n`);
    await phone.find(/^Lessons/, { timeout: 30_000 });
    await phone.write('paired-there-too');
    await phone.home();
    await phone.tap('Chess Coach', { type: 'Icon' });
    await sleep(3000);
    await phone.write('opened-again');
    await sleep(KEEPS_ITSELF);
    await app.stop();
    phone.quit('com.apple.webapp');
    await phone.home();
    await phone.tap('Chess Coach', { type: 'Icon' });
    await phone.find(/^Your desktop can’t be reached/, { timeout: 30_000 });
    await phone.write('opened-without-the-desktop');
  },
  async alone(phone, app, url) {
    await sleep(KEEPS_ITSELF);
    await app.stop();
    phone.quit();
    phone.open(url);
    await phone.find(/^Your desktop can’t be reached/, { timeout: 30_000 });
    await phone.write('menu');
    phone.quit();
    phone.open(`${url}/#/lesson/italian-game`);
    await phone.find('Start the Lesson', { timeout: 30_000 });
    await phone.write('a-lesson-never-opened-before');
  },
};

let failed = 0;
const pick = only ? only.split(',') : Object.keys(parts);
for (const name of pick) {
  // Each part has an app of its own, on a port of its own: nothing is left from the part before.
  const app = await startVerifyInstance({ seed: 'default', host: '0.0.0.0' });
  // Over Wi-Fi a phone gets plain http from an address that isn't localhost.
  const url = wifi ? app.url.replace('127.0.0.1', wifi) : app.url;
  const phone = await IPhone.start(udid, join(folder, name));
  const started = Date.now();
  try {
    phone.open(`${url}/#pair=${app.code}`);
    await phone.find(/^Lessons/, { timeout: 60_000 });
    // iOS 26 greets a new phone with a word about its menu.
    if (await phone.has('Close', 1500)) await phone.tap('Close');
    await parts[name]!(phone, app, url);
    console.log(`ok      ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
  } catch (error) {
    failed++;
    console.log(`FAILED  ${name}: ${(error as Error).message.replaceAll(app.code, '…')}`);
    // Never a picture with the pairing code in it, even of a phone that is about to be thrown away.
    const code = await phone.things().then((all) => all.some((t) => `${t.name} ${t.value}`.replaceAll(' ', '').toUpperCase().includes(app.code)), () => true);
    if (!code) await phone.write('failed').catch(() => {});
  }
  await app.stop();
}
process.exit(failed ? 1 : 0);
