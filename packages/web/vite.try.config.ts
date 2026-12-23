// The page that needs no install (src/try/): static files only, which work from any folder of any host.
// Nothing publishes it. Build it with `npm run build:try` and serve packages/web/dist-try.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { engineFiles, stockfish } from './vite-engine.ts';

const out = join(import.meta.dirname, 'dist-try');

/** What the page never asks for: a plain host can't run the Engine with threads, and the rest is the app's. */
const UNUSED = ['engine/stockfish-18-lite.js', 'engine/stockfish-18-lite.wasm', 'manifest.webmanifest', 'sample-question.png', 'icon-192.png', 'icon-512.png'];

function onlyWhatItNeeds(): Plugin {
  return { name: 'only-what-it-needs', apply: 'build', closeBundle: () => UNUSED.forEach((f) => rmSync(join(out, f), { force: true })) };
}

export default defineConfig({
  root: join(import.meta.dirname, 'try'),
  base: './',
  publicDir: join(import.meta.dirname, 'public'),
  plugins: [engineFiles(), stockfish(), svelte({ configFile: join(import.meta.dirname, 'svelte.config.js') }), onlyWhatItNeeds()],
  build: { outDir: out, emptyOutDir: true, target: 'es2022' },
});
