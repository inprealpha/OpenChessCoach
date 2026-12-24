// An Engine that runs each search once and repeats its answer. Verify mode's searches go to a fixed
// depth and start from nothing, so the same search always has the same result. The tests remember
// for one file; `npm run verify` remembers on disk, for every later run.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { EngineCancelled, type Analysis, type Engine } from '@chess-coach/shared/engine';
import { findThreat } from '@chess-coach/shared/threat';

export interface Memory {
  get(key: string): Analysis | undefined;
  set(key: string, analysis: Analysis): void;
}

export function remembering(engine: Engine, memory: Memory): Engine {
  const analyse: Engine['analyse'] = async (fen, options, onProgress) => {
    const { depth, multiPv, nodes, movetime, signal } = options;
    if (!depth || nodes || movetime || onProgress) return engine.analyse(fen, options, onProgress);
    const key = JSON.stringify([fen, depth, multiPv]);
    const known = memory.get(key);
    if (known) {
      // As with a real search, the backend gets to read its messages in between.
      await new Promise((resolve) => setImmediate(resolve));
      if (signal?.aborted) throw new EngineCancelled();
      return structuredClone(known);
    }
    // Only finished searches are kept: a cancelled one rejects here, a stopped one falls short.
    const found = await engine.analyse(fen, options);
    if (found.depth === depth) memory.set(key, structuredClone(found));
    return found;
  };
  return {
    ...(engine.lanes ? { lanes: engine.lanes } : {}),
    analyse,
    bestMove: (fen, options) => engine.bestMove(fen, options),
    threat: (fen, options) => findThreat((f, multiPv) => analyse(f, multiPv ? { ...options, multiPv } : options), fen),
    stop: () => engine.stop(),
    dispose: () => engine.dispose(),
  };
}

/** What the answers depend on besides the search: the Stockfish build and how the app talks to it. */
function engineBuild(): string {
  const { version } = createRequire(import.meta.url)('stockfish/package.json') as { version: string };
  const driver = readFileSync(fileURLToPath(import.meta.resolve('@chess-coach/shared/uci-engine')));
  return `${version} ${createHash('sha256').update(driver).digest('hex')}`;
}

/** A memory in `dir` that several runs can use at once. */
export function memoryOnDisk(dir: string): Memory {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'engine-memory.sqlite'));
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS searches (build TEXT, search TEXT, analysis TEXT NOT NULL, PRIMARY KEY (build, search)) WITHOUT ROWID;');
  const build = engineBuild();
  const read = db.prepare('SELECT analysis FROM searches WHERE build = ? AND search = ?');
  const write = db.prepare('INSERT OR REPLACE INTO searches VALUES (?, ?, ?)');
  return {
    get(key) {
      const row = read.get(build, key) as { analysis: string } | undefined;
      return row && (JSON.parse(row.analysis) as Analysis);
    },
    set: (key, analysis) => void write.run(build, key, JSON.stringify(analysis)),
  };
}
