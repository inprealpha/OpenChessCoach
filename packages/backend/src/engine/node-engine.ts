// The same Stockfish builds the browser uses, run under Node: single-threaded for coachctl, the
// tests, verify mode and each of the desktop's Engines (pool.ts, ADR 0007), so a position gets the
// same evaluation in both places, and multi-threaded for the scripts that prepare data.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { UciEngine } from '@chess-coach/shared/uci-engine';

const require = createRequire(import.meta.url);

interface StockfishModule {
  listener?: (line: string) => void;
  sendCommand(cmd: string): void;
}

type InitEngine = (path: string) => Promise<StockfishModule>;

type Build = 'lite' | 'lite-single';

const shared = new Map<Build, Promise<UciEngine>>();

/**
 * The process's Engine for a thread count: 1 is the single-threaded build used by coachctl, the
 * tests, verify mode and pool.ts (deterministic); more is the multi-threaded build, for scripts. A
 * WebAssembly build can only be loaded once per process, so every caller of a build shares it, with
 * the thread count of the first; searches queue one after another.
 * `dispose()` only stops the current search, because the build's "quit" command exits the whole
 * process.
 */
export function createNodeEngine(threads = 1): Promise<UciEngine> {
  const build: Build = threads > 1 ? 'lite' : 'lite-single';
  let engine = shared.get(build);
  if (!engine) {
    engine = load(build, threads);
    shared.set(build, engine);
    // A build that failed to load can be tried again.
    engine.catch(() => shared.delete(build));
  }
  return engine;
}

/** The threads for work nobody waits for: all but one core, between 1 and 4. The Engines are one more (pool.ts), as one is kept free. */
export function desktopThreads(cores = availableParallelism()): number {
  return Math.max(1, Math.min(4, cores - 1));
}

/**
 * In the npm package the loader sits next to the bundle and the engine is the web app's own copy
 * (the full stockfish package is far too big to install with npx); in the repo both come from
 * node_modules.
 */
function stockfish(build: Build): { init: InitEngine; engine: string } {
  const packaged = fileURLToPath(new URL('./stockfish/index.cjs', import.meta.url));
  if (existsSync(packaged)) {
    const file = build === 'lite' ? 'stockfish-18-lite.js' : 'stockfish-18-lite-single.js';
    return { init: require(packaged) as InitEngine, engine: fileURLToPath(new URL(`./web/engine/${file}`, import.meta.url)) };
  }
  return { init: require('stockfish') as InitEngine, engine: build };
}

let loading = 0;
let log = console.log;

async function load(build: Build, threads: number): Promise<UciEngine> {
  const { init, engine } = stockfish(build);
  // The build prints a banner while loading: stdout stays clean for coachctl's JSON, until the last of
  // several builds is loaded.
  if (loading++ === 0) {
    log = console.log;
    console.log = () => undefined;
  }
  // Its loader replaces the global fetch at once. Put back at once too, as another build may load meanwhile.
  const globalFetch = globalThis.fetch;
  let sf: StockfishModule;
  try {
    const module = init(engine);
    globalThis.fetch = globalFetch;
    sf = await module;
  } finally {
    if (--loading === 0) console.log = log;
  }
  let handler: ((line: string) => void) | undefined;
  sf.listener = (line) => handler?.(line);
  const uci = new UciEngine(
    {
      send: (cmd) => sf.sendCommand(cmd),
      listen: (h) => {
        handler = h;
      },
      close: () => sf.sendCommand('stop'),
    },
    { threads, deterministic: threads === 1 },
  );
  await uci.whenReady();
  return uci;
}
