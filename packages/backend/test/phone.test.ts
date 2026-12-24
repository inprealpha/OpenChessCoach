// Whether a phone is paired: first run on a desktop browser asks the Player to pair one until it is.
import { describe, expect, it } from 'vitest';
import { pairDevice } from '../src/client.ts';
import { client, instance, rows } from './helpers.ts';

describe('a paired phone', () => {
  it('is none of the desktop browsers, nor coachctl', async () => {
    const app = await instance({ seed: 'empty' });
    await pairDevice(app.url, app.code, 'Windows browser');
    const c = await client(app);
    expect((await c.request('pairing.info', {})).phone).toEqual({ paired: false });
  });

  it('is told to every connected screen', async () => {
    const app = await instance({ seed: 'empty' });
    const desktop = await client(app);
    await pairDevice(app.url, app.code, 'Android browser');
    // The event says so itself: a screen showing the QR code needn't fetch it again.
    await expect.poll(() => desktop.events).toContainEqual({ kind: 'device-paired', phone: { paired: true } });
    expect((await desktop.request('pairing.info', {})).phone).toEqual({ paired: true });
  });

  it('is not a desktop browser that pairs', async () => {
    const app = await instance({ seed: 'empty' });
    const desktop = await client(app);
    await pairDevice(app.url, app.code, 'Mac browser');
    await expect.poll(() => desktop.events).toContainEqual({ kind: 'device-paired', phone: { paired: false } });
    expect((await desktop.request('pairing.info', {})).phone.paired).toBe(false);
  });

  it('renames a device to a phone or tablet name it gives when it connects, never away from one', async () => {
    const app = await instance({ seed: 'empty' });
    const ipad = await pairDevice(app.url, app.code, 'Mac browser');
    const desktop = await client(app);
    expect((await desktop.request('pairing.info', {})).phone.paired).toBe(false);
    // An iPad that paired as a Mac before the app told them apart counts once it connects.
    await (await client(app, ipad)).request('hello', { client: 'web', deviceName: 'iPhone or iPad browser' });
    expect((await desktop.request('pairing.info', {})).phone).toEqual({ paired: true });
    // An Android tablet in desktop mode with a trackpad calls itself Linux, but stays a tablet.
    const tablet = await pairDevice(app.url, app.code, 'Android browser');
    await (await client(app, tablet)).request('hello', { client: 'web', deviceName: 'Linux browser' });
    // A desktop browser keeps the name it paired under, and so does a client that gives none, such as coachctl.
    await desktop.request('hello', { client: 'web', deviceName: 'Linux browser' });
    await desktop.request('hello', { client: 'coachctl' });
    const names = rows<{ name: string }>(app, 'SELECT name FROM devices ORDER BY created_at, rowid').map((d) => d.name);
    expect(names).toEqual(['verify-handshake', 'iPhone or iPad browser', 'Android browser']);
  });

  it('is gone after a pairing reset', async () => {
    const app = await instance();
    const c = await client(app);
    // The default seed has a phone paired.
    expect((await c.request('pairing.info', {})).phone).toEqual({ paired: true });
    const { token } = await c.request('pairing.reset', {});
    const fresh = await client(app, token);
    expect((await fresh.request('pairing.info', {})).phone).toEqual({ paired: false });
  });
});
