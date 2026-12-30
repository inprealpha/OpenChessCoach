// What a stranger on the network or a broken device can do to the desktop.
import { connect } from 'node:net';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { client, instance } from './helpers.ts';

/** Sends bytes as they are, and gives what came back once the desktop closed the connection. */
function raw(url: string, text: string): Promise<string> {
  return new Promise((resolve) => {
    let got = '';
    const socket = connect(Number(new URL(url).port), '127.0.0.1', () => socket.write(text));
    socket.on('data', (d) => { got += String(d); });
    socket.on('error', () => undefined);
    socket.on('close', () => resolve(got));
  });
}

describe('the desktop stays up', () => {
  it('when anyone asks for an address that is none', async () => {
    const app = await instance();
    const upgrade = 'Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==';
    expect(await raw(app.url, `GET // HTTP/1.1\r\nHost: x\r\n${upgrade}\r\n\r\n`)).toBe('');
    expect(await raw(app.url, 'GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')).toMatch(/^HTTP\/1.1 400/);
    expect((await fetch(`${app.url}/api/pair`, { method: 'POST', body: 'null' })).status).toBe(401);
    expect((await fetch(`${app.url}/api/health`)).status).toBe(200);
  });

  it.each([
    ['larger than it takes', (ws: WebSocket) => ws.send('x'.repeat(5_000_000))],
    ['that is no WebSocket frame', (ws: WebSocket) => (ws as unknown as { _socket: NodeJS.WritableStream })._socket.write(Buffer.from([255, 255, 255, 255]))],
  ])('when a paired device sends a message %s', async (_what, send) => {
    const app = await instance();
    const ws = new WebSocket(`${app.url.replace('http', 'ws')}/ws?token=${app.token}`);
    ws.on('error', () => undefined);
    await new Promise((resolve) => ws.once('open', resolve));
    send(ws);
    await new Promise((resolve) => ws.once('close', resolve));
    expect((await fetch(`${app.url}/api/health`)).status).toBe(200);
  });

  it.each(['constructor', 'toString', '__proto__'])('when a message is of the type "%s"', async (type) => {
    const c = await client(await instance());
    await expect(c.request(type as 'hello', { client: 'test' })).rejects.toMatchObject({ code: 'unknown-type' });
  });
});

it('no other page can show the app in a frame', async () => {
  const app = await instance();
  for (const path of ['/', '/api/health', '/nothing.js']) {
    expect((await fetch(app.url + path)).headers.get('content-security-policy')).toBe("frame-ancestors 'self'");
  }
});
