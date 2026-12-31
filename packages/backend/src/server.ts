// One port serves the built web app, the pairing endpoint and the WebSocket.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  CLOSE_UNAUTHORISED,
  isClientMessage,
  PROTOCOL_VERSION,
  type RequestType,
  type ServerEvent,
  type ServerMessage,
} from '@chess-coach/shared/protocol';
import type { Clock } from './clock.ts';
import { openDb, type Db } from './db.ts';
import { AppError, savingProblem } from './errors.ts';
import { handlers, type AppContext, type RequestContext } from './handlers/index.ts';
import { lanAddress, pairUrl } from './network.ts';
import { NewestVersion } from './newest.ts';
import { Pairing, PairingRefused, type Device } from './pairing.ts';
import { phoneStatus } from './phone.ts';
import { sameKey, type InstanceKeys } from './running.ts';
import { serveStatic } from './static.ts';
import { CoachService } from './coach/service.ts';
import { createNodeEngine } from './engine/node-engine.ts';
import type { AtLogin } from './at-login.ts';
import { EnginePool } from './engine/pool.ts';
import { DESKTOP_ENGINE, EngineService } from './engine/service.ts';
import type { Engine } from '@chess-coach/shared/engine';
import type { CoachPort } from './coach/port.ts';
import type { PupilPosition } from './pupil-moves.ts';
import { NewPositions, type NewPosition } from './new-positions.ts';
import { TemptingMovesService } from './tempting-moves/service.ts';
import { TunnelManager, type TunnelStarter } from './tunnel.ts';
import { countToday, Usage } from './usage.ts';
import { verifyRoutes } from './verify/routes.ts';

export interface EngineConfig {
  /** Fixed search depth for analysis in the browser; verify mode keeps it low, and has the desktop use it too. */
  depth: number;
  multiPv: number;
  /** Force a single thread, for repeatable verify-mode results. */
  singleThread: boolean;
}

export interface AppOptions {
  dataDir: string;
  host: string;
  port: number;
  /** Tried in turn when `port` is taken. */
  otherPorts?: readonly number[];
  webRoot: string;
  verify: boolean;
  coach: CoachPort;
  clock: Clock;
  version: string;
  engine: EngineConfig;
  fetch?: typeof fetch;
  tunnelStarter?: TunnelStarter;
  /** Host name to put in URLs instead of the LAN address. */
  publicHost?: string;
  log?: (line: string) => void;
  /** Starts the desktop's Engine; by default the Node build, single-threaded when `engine.singleThread` is set. */
  engineStarter?: () => Promise<Engine>;
  /** Sees every event broadcast to clients, for example to print a new QR code. */
  onEvent?: (event: ServerEvent) => void;
  /** Where the moves a Player would reach for come from; the fixed fake by default. */
  temptingMoves?: TemptingMovesService;
  /** Other people's positions, for Safe moves; none by default. */
  newPositions?: readonly NewPosition[];
  pupilPositions?: readonly PupilPosition[];
  /** For a start the owner can find and stop again (running.ts). */
  instance?: InstanceKeys & { stop: () => void; background: boolean };
  /** For an app that can start when its owner logs in (at-login.ts). */
  atLogin?: AtLogin;
  /** Where a day of use goes for a Player who agreed (usage.ts); nowhere by default. */
  usageAddress?: string;
  /** Where to ask for the newest version (newest.ts); by default nobody is asked. */
  latestRelease?: string;
}

export interface RunningApp {
  port: number;
  /** Address of this install on the local network now: it changes when the desktop joins another Wi-Fi. */
  readonly lanUrl: string;
  /** Address on this desktop. */
  localUrl: string;
  db: Db;
  pairing: Pairing;
  coach: CoachService;
  context: AppContext;
  close(): Promise<void>;
}

export async function startApp(options: AppOptions): Promise<RunningApp> {
  const db = openDb(options.dataDir);
  const pairing = new Pairing(db, options.clock);
  const sockets = new Set<WebSocket>();
  const working = new Map<string, number>();
  const broadcast = (event: ServerEvent) => {
    options.onEvent?.(event);
    const msg = JSON.stringify({ v: PROTOCOL_VERSION, type: 'event', event } satisfies ServerMessage);
    for (const s of sockets) if (s.readyState === s.OPEN) s.send(msg);
  };
  const coach = new CoachService(db, options.clock, options.coach, (status) => broadcast({ kind: 'coach-status', status }));
  const newPositions = new NewPositions(options.newPositions ?? []);
  const desktopEngine = new EngineService(
    options.engineStarter ?? (() => (options.engine.singleThread ? createNodeEngine(1) : EnginePool.forDesktop())),
    // Verify mode searches the same everywhere.
    options.engine.singleThread ? { depth: options.engine.depth, multiPv: options.engine.multiPv } : DESKTOP_ENGINE,
    (fen) => newPositions.deeperLines(fen),
  );
  const log = options.log ?? (() => {});

  const server = createServer();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  await listen(server, [options.port, ...(options.otherPorts ?? [])], options.host).catch((err: unknown) => {
    coach.close();
    db.close();
    throw err;
  });
  const port = (server.address() as AddressInfo).port;
  const lanUrl = () => `http://${options.publicHost ?? (options.host === '127.0.0.1' || options.host === 'localhost' ? '127.0.0.1' : lanAddress())}:${port}`;
  const localUrl = `http://localhost:${port}`;

  const tunnel = new TunnelManager({
    localUrl: `http://127.0.0.1:${port}`,
    dataDir: options.dataDir,
    onChange: (state) => broadcast({ kind: 'tunnel', tunnel: state }),
    log,
    ...(options.tunnelStarter ? { starter: options.tunnelStarter } : {}),
  });

  const usage = new Usage({
    db,
    clock: options.clock,
    fetch: options.fetch ?? fetch,
    address: options.usageAddress ?? '',
    version: options.version,
    // As it runs now: --coach off isn't saved.
    coach: () => coach.settings().coachProvider,
  });
  const newest = new NewestVersion({
    db,
    clock: options.clock,
    fetch: options.fetch ?? fetch,
    address: options.latestRelease ?? '',
    version: options.version,
    onNewer: (newer) => broadcast({ kind: 'newer-version', newer }),
  });
  const stopping = new AbortController();
  const context: AppContext = {
    db,
    clock: options.clock,
    pairing,
    coach,
    desktopEngine,
    verify: options.verify,
    version: options.version,
    engine: options.engine,
    get lanUrl() {
      return lanUrl();
    },
    localUrl,
    tunnel,
    usage,
    newest,
    fetch: options.fetch ?? fetch,
    broadcast,
    log,
    revalidate: () => {
      for (const s of sockets) if (!pairing.verify(tokens.get(s))) s.close(CLOSE_UNAUTHORISED, 'Pairing was reset');
    },
    stopping: stopping.signal,
    temptingMoves: options.temptingMoves ?? TemptingMovesService.fake(),
    newPositions,
    pupilPositions: options.pupilPositions ?? [],
    ...(options.instance?.background ? { stop: options.instance.stop } : {}),
    ...(options.atLogin ? { atLogin: options.atLogin } : {}),
  };

  server.on('request', (req, res) => {
    handleHttp(context, options, req, res).catch((err: unknown) => {
      log(`HTTP error: ${String(err)}`);
      if (!res.headersSent) json(res, 500, { error: 'Something went wrong on the desktop.' });
    });
  });

  server.on('upgrade', (req, socket, head) => {
    // Node takes its own handlers off a socket it hands over, and an error nobody hears stops the app.
    socket.on('error', () => socket.destroy());
    const url = addressOf(req);
    if (url?.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const device = pairing.verify(url.searchParams.get('token'));
    if (!device) {
      // Refused before the upgrade, whichever route the connection came by.
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    const token = url.searchParams.get('token') as string;
    wss.handleUpgrade(req, socket, head, (ws) => {
      tokens.set(ws, token);
      sockets.add(ws);
      ws.on('close', () => sockets.delete(ws));
      // A message too large or not a WebSocket frame: `ws` closes the connection itself.
      ws.on('error', (err) => log(`A connection was closed: ${err.message}`));
      attachSocket(context, ws, device, working);
    });
  });

  const settings = (await import('./settings.ts')).getSettings(db);
  if (settings.tunnelEnabled) tunnel.start({ patient: true }).catch((err: unknown) => log(`Tunnel failed to start: ${String(err)}`));

  usage.start();
  newest.start();

  let closed = false;
  return {
    port,
    get lanUrl() {
      return lanUrl();
    },
    localUrl,
    db,
    pairing,
    coach,
    context,
    close: async () => {
      if (closed) return;
      closed = true;
      await usage.close();
      await newest.close();
      await tunnel.stop();
      await context.temptingMoves.close();
      for (const s of sockets) s.terminate();
      stopping.abort();
      // Verify mode's Engine is shared by every instance in the process.
      if (!options.engineStarter && !options.engine.singleThread) desktopEngine.close();
      coach.close();
      wss.close();
      // Close open keep-alive connections at once, or close() waits for a browser that keeps polling.
      const closing = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeAllConnections();
      await closing;
      db.close();
    },
  };
}

async function listen(server: Server, ports: readonly number[], host: string): Promise<void> {
  for (const [i, port] of ports.entries()) {
    try {
      return await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE' || i === ports.length - 1) throw err;
    }
  }
}

/** The most requests one device may have waiting. A screen has a few; without an end, one device could keep the Engine from every other. */
const MAX_WAITING = 50;

/** What the Player does that a screen left open, here or on another device, shows too. */
const CHANGES: ReadonlySet<string> = new Set<RequestType>([
  'chances.answer', 'chances.seen', 'games.delete', 'games.importPgn', 'games.importPgns', 'games.importUser', 'games.saveEngineGame', 'games.setSide',
  'lessons.update', 'profile.update', 'puzzles.record', 'review.start', 'settings.update',
]);

/** `working` counts each device's requests, over all its connections. */
function attachSocket(context: AppContext, ws: WebSocket, device: Device, working: Map<string, number>): void {
  const inflight = new Map<string, { type: string; abort: AbortController }>();
  const send = (msg: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };
  ws.on('close', () => {
    for (const c of inflight.values()) c.abort.abort();
  });
  ws.on('message', (data) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(data));
    } catch {
      send({ v: PROTOCOL_VERSION, id: '', type: 'error', ok: false, code: 'bad-request', message: 'Messages must be JSON.' });
      return;
    }
    if (!isClientMessage(parsed)) {
      send({ v: PROTOCOL_VERSION, id: '', type: 'error', ok: false, code: 'bad-request', message: 'Messages need v, id and type.' });
      return;
    }
    const { id, type, v } = parsed;
    if (!context.pairing.verify(tokenOf(ws))) {
      ws.close(CLOSE_UNAUTHORISED, 'Pairing was reset');
      return;
    }
    // The published 0.5.2 Games screen treats every list error as a lost
    // desktop, even after receiving a reload notice. Its read-only list
    // request still has the same shape. All writes require a current tab.
    if (v !== PROTOCOL_VERSION && !(v === 5 && type === 'games.list')) {
      const message = 'Your desktop updated. Reload this tab to continue.';
      // A tab still running the previous build may silently drop a failed hello.
      // Its Board can display the reload instruction in the Coach status.
      if (type === 'hello') send({ v: PROTOCOL_VERSION, type: 'event', event: { kind: 'coach-status', status: { state: 'unavailable', reason: message } } });
      send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: 'version-mismatch', message });
      return;
    }
    // Only its own keys: every object also answers to names such as "constructor".
    const handler = Object.hasOwn(handlers, type) ? (handlers as Record<string, (req: unknown, ctx: RequestContext) => Promise<unknown>>)[type] : undefined;
    if (!handler) {
      send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: 'unknown-type', message: `Unknown message type ${type}.` });
      return;
    }
    if (inflight.has(id)) {
      send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: 'bad-request', message: 'That request is already running.' });
      return;
    }
    const waiting = working.get(device.id) ?? 0;
    if (waiting >= MAX_WAITING && type !== 'coach.cancel') {
      send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: 'bad-request', message: 'This device is asking for too much at once. Wait a moment, then try again.' });
      return;
    }
    working.set(device.id, waiting + 1);
    const abort = new AbortController();
    inflight.set(id, { type, abort });
    const ctx: RequestContext = {
      app: context,
      device,
      // Also when the app closes: Codex and OpenCode went on answering a desktop that had quit.
      signal: AbortSignal.any([abort.signal, context.stopping]),
      cancelCoach: (requestId) => {
        const request = inflight.get(requestId);
        if (request?.type !== 'coach.ask' || request.abort.signal.aborted) return false;
        request.abort.abort();
        return true;
      },
      connected: () => ws.readyState === ws.OPEN,
      delta: (text, status, checked, board) =>
        send({ v: PROTOCOL_VERSION, id, type: 'coach.delta', text, ...(status !== undefined ? { status } : {}), ...(checked ? { checked } : {}), ...(board ? { board } : {}) }),
      progress: (done, total) => send({ v: PROTOCOL_VERSION, id, type: 'progress', done, total }),
      setToken: (token) => tokens.set(ws, token),
    };
    handler(parsed, ctx)
      .then((result) => {
        send({ v: PROTOCOL_VERSION, id, type: 'result', ok: true, data: result });
        if (CHANGES.has(type)) context.broadcast({ kind: 'changed' });
      })
      .catch((err: unknown) => {
        if (err instanceof AppError && err.cause) context.log(`Request ${type} failed: ${String(err.cause)}`);
        if (err instanceof AppError) send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: err.code, message: err.message, ...(err.until ? { until: err.until.toISOString() } : {}) });
        else {
          // Cut off because the app is closing: no fault, and the database may be closed by now.
          if (context.stopping.aborted) return;
          const problem = savingProblem(err);
          context.log(`Request ${type} failed: ${problem ?? (err instanceof Error ? (err.stack ?? err.message) : String(err))}`);
          send({ v: PROTOCOL_VERSION, id, type: 'error', ok: false, code: 'internal', message: problem ?? 'Something went wrong on the desktop.' });
          countToday(context.db, context.clock, `failed:${type}`);
        }
      })
      // Counting it saves too, which a full disk refuses.
      .catch((err: unknown) => context.log(`A failed request wasn’t counted: ${savingProblem(err) ?? String(err)}`))
      .finally(() => {
        inflight.delete(id);
        const left = working.get(device.id)! - 1;
        if (left) working.set(device.id, left);
        else working.delete(device.id);
      });
  });
}

const tokens = new WeakMap<WebSocket, string>();
function tokenOf(ws: WebSocket): string | undefined {
  return tokens.get(ws);
}

async function handleHttp(context: AppContext, options: AppOptions, req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Cross-origin isolation lets Stockfish run multi-threaded where the browser allows it. Verify mode has one thread, and
  // goes without: for this header a browser moves the page to a new process, and Playwright's WebKit lost about 1 in 200
  // first pages doing so, plain ones too. A phone on the Wi-Fi never does it, as it takes the header only over https.
  if (!options.engine.singleThread) res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // No other page shows the app in a frame, where it could guide the Player's clicks. The app frames itself (keep-app.svelte.ts).
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
  const url = addressOf(req);
  if (!url) return json(res, 400, { error: 'Bad request' });

  if (url.pathname === '/api/health' && req.method === 'GET') {
    // In verify mode the process id lets coachctl doctor check the port belongs to its own run.
    json(res, 200, { ok: true, protocol: PROTOCOL_VERSION, version: context.version, verify: context.verify, ...(context.verify ? { pid: process.pid } : {}), ...(options.instance ? { instance: options.instance.id } : {}) });
    return;
  }
  if (url.pathname === '/api/stop' && req.method === 'POST') {
    // The key is only in the owner's data folder: `--stop` reads it there (running.ts).
    if (!options.instance || !sameKey(bearer(req), options.instance.stopKey)) return json(res, 401, { error: 'Only this desktop can stop the app.' });
    json(res, 200, { stopping: true });
    options.instance.stop();
    return;
  }
  if (url.pathname === '/api/config' && req.method === 'GET') {
    json(res, 200, { protocol: PROTOCOL_VERSION, verify: context.verify, engine: context.engine });
    return;
  }
  if (url.pathname === '/api/pair' && req.method === 'POST') {
    const body = (await readJson(req)) as { code?: unknown; deviceName?: unknown };
    const name = String(body.deviceName ?? 'Device');
    try {
      const result = context.pairing.pair(String(body.code ?? ''), name);
      context.log(`Paired a new device (${name}).`);
      // A screen showing the QR code, such as the main menu's, says when the phone has paired.
      context.broadcast({ kind: 'device-paired', phone: phoneStatus(context.db) });
      json(res, 200, result);
    } catch (err) {
      if (err instanceof PairingRefused) json(res, 401, { error: err.message });
      else throw err;
    }
    return;
  }
  if (url.pathname === '/api/session' && req.method === 'GET') {
    const device = context.pairing.verify(bearer(req));
    if (device) json(res, 200, { deviceId: device.id, deviceName: device.name });
    else json(res, 401, { error: 'This device is not paired. Scan the QR code shown on the desktop.' });
    return;
  }
  if (url.pathname === '/api/maia' && req.method === 'GET') {
    if (!context.pairing.verify(bearer(req))) return json(res, 401, { error: 'This device is not paired.' });
    const model = context.temptingMoves.packedModel();
    if (!model) return json(res, 404, { error: 'This desktop doesn’t have the model yet.' });
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': model.length, 'cache-control': 'no-store' }).end(model);
    return;
  }
  if (url.pathname.startsWith('/__verify/')) {
    if (!context.verify) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (!context.pairing.verify(bearer(req))) {
      json(res, 401, { error: 'Pair first: verify routes need a device token.' });
      return;
    }
    await verifyRoutes(context, url, req, res);
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    json(res, 404, { error: 'Not found' });
    return;
  }
  serveStatic(options.webRoot, req, res);
}

/** The address asked for, or undefined for one that is none, such as "//": anyone can send that, paired or not. */
function addressOf(req: IncomingMessage): URL | undefined {
  return URL.parse(req.url ?? '/', 'http://x') ?? undefined;
}

function bearer(req: IncomingMessage): string | undefined {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
}

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1_000_000) throw new Error('Body too large');
    chunks.push(chunk as Buffer);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
  } catch {
    return {};
  }
}

export { pairUrl };
