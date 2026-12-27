// An evening on an iPhone, in the real Safari. Run it by hand: Actions, Real Safari.
//   node e2e/real-safari/evening.ts <simulator udid> <folder for pictures> [parts]
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startVerifyInstance, type VerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { IPhone } from './iphone.ts';

const [udid, folder, only] = process.argv.slice(2);
if (!udid || !folder) throw new Error('Usage: node e2e/real-safari/evening.ts <udid> <folder> [part,part]');
const wifi = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address;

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
    await phone.dragMove('e2e4');
    await sleep(1500);
    await phone.picture('dragged-e4');
    await phone.tapMove('e7e5');
    await sleep(1500);
    await phone.write('tapped-e5');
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
    await phone.find(/Second chances/, { timeout: 60_000 });
    await parts[name]!(phone, app, url);
    console.log(`ok      ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
  } catch (error) {
    failed++;
    console.log(`FAILED  ${name}: ${(error as Error).message.replaceAll(app.code, '…')}`);
    await phone.write('failed').catch(() => {});
  }
  await app.stop();
}
process.exit(failed ? 1 : 0);
