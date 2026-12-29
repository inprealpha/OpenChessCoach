import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** The files worth compressing; pictures and fonts already are. The Engine shrinks from 7.3 to 5.6 MB. */
const COMPRESSED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.wasm', '.txt']);

/**
 * In one piece. Node's default is 16 KB at a time, and each piece waits its turn behind everything else
 * the desktop is doing: 350 turns for the Engine, which took seconds, and on a busy desktop longer than
 * a phone waits.
 */
const compress = (body: Buffer) => promisify(gzip)(body, { chunkSize: Math.max(16_384, body.length) });

interface Prepared {
  /** Names the content, so a device that has it already gets a short "not modified" instead. */
  etag: string;
  /** The compressed file, for a type that shrinks. */
  gzipped: Buffer | null;
}
/** Each file is read and compressed once per version of it on disk, then kept. */
const prepared = new Map<string, { version: string; file: Promise<Prepared> }>();

function prepare(file: string): Promise<Prepared> {
  const { mtimeMs, size } = statSync(file);
  const version = `${mtimeMs} ${size}`;
  const known = prepared.get(file);
  if (known?.version === version) return known.file;
  const fresh = readFile(file).then(async (body) => ({
    etag: `W/"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`,
    gzipped: COMPRESSED.has(extname(file)) ? await compress(body) : null,
  }));
  prepared.set(file, { version, file: fresh });
  // A file that couldn't be read is tried again next time.
  fresh.catch(() => prepared.delete(file));
  return fresh;
}

function takesGzip(req: IncomingMessage): boolean {
  const accepted = String(req.headers['accept-encoding'] ?? '').split(',').map((e) => e.trim());
  return accepted.some((e) => /^gzip\b/i.test(e) && !/;\s*q=0(\.0*)?$/.test(e));
}

/** Serves the built web app, falling back to index.html for client-side routes. */
export function serveStatic(root: string, req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://x');
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('Bad request');
    return;
  }
  const rootAbs = resolve(root);
  let file = normalize(join(rootAbs, decodedPath));
  if (!file.startsWith(rootAbs + sep) && file !== rootAbs) {
    res.writeHead(403).end();
    return;
  }
  const found = existsSync(file) && !statSync(file).isDirectory();
  // A missing file is a 404, never the app: a tab still running the previous build asks for its
  // old chunks, and index.html in their place would fail as a script and be cached for a year.
  if (!found && (extname(url.pathname) !== '' || url.pathname.startsWith('/assets/'))) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('Not found');
    return;
  }
  if (!found) file = join(rootAbs, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(503, { 'content-type': 'text/plain' }).end('The web app has not been built. Run `npm run build`.');
    return;
  }
  void send(file, found && url.pathname.startsWith('/assets/'), req, res).catch(() => res.destroy());
}

async function send(file: string, immutable: boolean, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { etag, gzipped } = await prepare(file);
  // A page on the Wi-Fi address asks for files to keep: see lib/keep-app.svelte.ts.
  const keep = immutable || req.headers['x-keep'] === '1' || /(^|; )keep=1(;|$)/.test(req.headers.cookie ?? '');
  const headers = {
    'cache-control': keep ? `public, max-age=31536000${immutable ? ', immutable' : ''}` : 'no-cache',
    etag,
    ...(gzipped ? { vary: 'accept-encoding' } : {}),
  };
  if (req.headers['if-none-match']?.split(',').some((t) => t.trim() === etag)) {
    res.writeHead(304, headers).end();
    return;
  }
  const zipped = gzipped && takesGzip(req) ? gzipped : null;
  const body = zipped ?? (await readFile(file));
  res.writeHead(200, {
    ...headers,
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'content-length': body.length,
    ...(zipped ? { 'content-encoding': 'gzip' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}
