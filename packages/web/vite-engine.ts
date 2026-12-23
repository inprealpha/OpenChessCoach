// The Stockfish files both builds of the web app ship: the app itself (vite.config.ts) and the page that
// needs no install (vite.try.config.ts).
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

const require = createRequire(import.meta.url);

const ENGINE_FILES = ['stockfish-18-lite-single.js', 'stockfish-18-lite-single.wasm', 'stockfish-18-lite.js', 'stockfish-18-lite.wasm'];
const stockfishBin = join(dirname(require.resolve('stockfish/package.json')), 'bin');
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const engineHashes = Object.fromEntries(ENGINE_FILES.map((f) => [f, sha256(readFileSync(join(stockfishBin, f)))]));
export const ENGINE_CACHE = `chess-coach-engine-${sha256(JSON.stringify(engineHashes)).slice(0, 12)}`;

/** Tells the app which Engine it was built with, so a device keeps the right one (lib/engine/engine-files.ts). */
export function engineFiles(): Plugin {
  const id = 'virtual:engine-files';
  return {
    name: 'engine-files',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (resolved) =>
      resolved === `\0${id}` ? `export const ENGINE_CACHE = ${JSON.stringify(ENGINE_CACHE)};\nexport const ENGINE_FILES = ${JSON.stringify(engineHashes)};` : undefined,
  };
}

/** Copies the Stockfish WebAssembly builds next to the app (ADR 0003). */
export function stockfish(): Plugin {
  const copy = () => {
    const out = join(import.meta.dirname, 'public', 'engine');
    mkdirSync(out, { recursive: true });
    for (const f of ENGINE_FILES) {
      copyFileSync(join(stockfishBin, f), join(out, f));
    }
  };
  return { name: 'copy-stockfish', buildStart: copy };
}
