// One single-threaded Engine in a process of its own, for pool.ts: a WebAssembly build can only be
// loaded once per process, and Stockfish's doesn't load in a Node worker thread.
import type { AnalyseOptions } from '@chess-coach/shared/engine';
import { createNodeEngine } from './node-engine.ts';

const send = (msg: unknown) => process.send?.(msg);
let searching = new AbortController();

process.on('message', (msg: 'stop' | { fen: string; options: Omit<AnalyseOptions, 'signal'> }) => {
  if (msg === 'stop') {
    searching.abort();
    return;
  }
  searching = new AbortController();
  const { signal } = searching;
  void createNodeEngine(1)
    .then((e) => e.analyse(msg.fen, { ...msg.options, signal }))
    .then((analysis) => send({ analysis }), (err: unknown) => send({ failed: String(err) }));
});
// The app is gone, however it ended.
process.on('disconnect', () => process.exit());
// Ctrl+C reaches the whole terminal group: the app closes first, and this follows it.
process.on('SIGINT', () => undefined);

createNodeEngine(1).then(() => send({ ready: true }), (err: unknown) => send({ failed: err instanceof Error ? err.message : String(err) }));
