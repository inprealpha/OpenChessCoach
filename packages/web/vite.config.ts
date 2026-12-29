import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { defineConfig, type CSSOptions, type Plugin } from 'vite';

const require = createRequire(import.meta.url);

const ENGINE_FILES = ['stockfish-18-lite-single.js', 'stockfish-18-lite-single.wasm', 'stockfish-18-lite.js', 'stockfish-18-lite.wasm'];
const stockfishBin = join(dirname(require.resolve('stockfish/package.json')), 'bin');
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const engineHashes = Object.fromEntries(ENGINE_FILES.map((f) => [f, sha256(readFileSync(join(stockfishBin, f)))]));
const ENGINE_CACHE = `chess-coach-engine-${sha256(JSON.stringify(engineHashes)).slice(0, 12)}`;

/** Tells the app which Engine it was built with, so a device keeps the right one (lib/engine/engine-files.ts). */
function engineFiles(): Plugin {
  const id = 'virtual:engine-files';
  return {
    name: 'engine-files',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (resolved) =>
      resolved === `\0${id}` ? `export const ENGINE_CACHE = ${JSON.stringify(ENGINE_CACHE)};\nexport const ENGINE_FILES = ${JSON.stringify(engineHashes)};` : undefined,
  };
}

/** Copies the Stockfish WebAssembly builds next to the app. */
function stockfish(): Plugin {
  const copy = () => {
    const out = join(import.meta.dirname, 'public', 'engine');
    mkdirSync(out, { recursive: true });
    for (const f of ENGINE_FILES) {
      copyFileSync(join(stockfishBin, f), join(out, f));
    }
  };
  return { name: 'copy-stockfish', buildStart: copy };
}

/** The Engine is kept by the page, only the build a browser uses. */
const NOT_PRECACHED = (f: string) => f === '/index.html' || f.startsWith('/engine/');

/** Writes dist/sw.js with the built files in its precache list, so the app opens with the desktop unreachable, and the same list as files.json for the pages that can have no service worker. */
function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir.startsWith('/') ? config.build.outDir : join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string): void => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, e.name);
          if (e.isDirectory()) walk(full);
          else if (e.name !== 'sw.js' && e.name !== 'files.json') files.push(`/${relative(outDir, full).split('\\').join('/')}`);
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const template = readFileSync(join(import.meta.dirname, 'src', 'sw-template.js'), 'utf8');
      const kept = ['/', ...files.filter((f) => !NOT_PRECACHED(f))];
      // Such a page runs the Engine on one thread, and its Worker loads the script by its address.
      writeFileSync(join(outDir, 'files.json'), JSON.stringify([...kept, '/engine/stockfish-18-lite-single.js']));
      const sw = template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(kept))
        .replace('__ENGINE_CACHE__', ENGINE_CACHE);
      // A placeholder left in would stop the service worker from ever installing.
      if (/__(VERSION|FILES|ENGINE_CACHE)__/.test(sw)) throw new Error('sw-template.js must use __VERSION__, __FILES__ and __ENGINE_CACHE__ exactly once each.');
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

type PostcssPlugins = NonNullable<Exclude<CSSOptions['postcss'], string | undefined>['plugins']>;

/** `:hover` counts only where something can hover: a phone keeps it on what was tapped last, until the next tap. */
const hoverNeedsAMouse: PostcssPlugins[number] = {
  postcssPlugin: 'hover-needs-a-mouse',
  Rule(rule, { AtRule }) {
    const around = rule.parent;
    if (around?.type === 'atrule' && 'params' in around && around.params === '(hover: hover)') return;
    const hovered = rule.selectors.filter((s) => s.includes(':hover'));
    if (!hovered.length) return;
    const others = rule.selectors.filter((s) => !hovered.includes(s));
    const withMouse = new AtRule({ name: 'media', params: '(hover: hover)' });
    withMouse.append(rule.clone({ selectors: hovered }));
    rule.after(withMouse);
    if (others.length) rule.selectors = others;
    else rule.remove();
  },
};

const backend = process.env.COACH_BACKEND ?? 'http://127.0.0.1:8737';

export default defineConfig({
  plugins: [engineFiles(), stockfish(), svelte(), serviceWorker()],
  css: { postcss: { plugins: [hoverNeedsAMouse] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    proxy: {
      '/api': backend,
      '/__verify': backend,
      '/ws': { target: backend.replace('http', 'ws'), ws: true },
    },
  },
});
