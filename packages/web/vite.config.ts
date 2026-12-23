import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { ENGINE_CACHE, engineFiles, stockfish } from './vite-engine.ts';

/** The Engine is kept by the page, only the build a browser uses. */
const NOT_PRECACHED = (f: string) => f === '/index.html' || f.startsWith('/engine/');

/** Writes dist/sw.js with the built files in its precache list, so the app opens with the desktop unreachable. */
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
          else if (e.name !== 'sw.js') files.push(`/${relative(outDir, full).split('\\').join('/')}`);
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const template = readFileSync(join(import.meta.dirname, 'src', 'sw-template.js'), 'utf8');
      const sw = template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(['/', ...files.filter((f) => !NOT_PRECACHED(f))]))
        .replace('__ENGINE_CACHE__', ENGINE_CACHE);
      // A placeholder left in would stop the service worker from ever installing.
      if (/__(VERSION|FILES|ENGINE_CACHE)__/.test(sw)) throw new Error('sw-template.js must use __VERSION__, __FILES__ and __ENGINE_CACHE__ exactly once each.');
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

const backend = process.env.COACH_BACKEND ?? 'http://127.0.0.1:8737';

export default defineConfig({
  plugins: [engineFiles(), stockfish(), svelte(), serviceWorker()],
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
