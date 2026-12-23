// Stockfish compiled to WebAssembly, running in a Web Worker so the board never freezes (ADR 0003).
import type { EngineBuild } from './engine-files.ts';
import { UciEngine, type UciEngineOptions } from '@chess-coach/shared/uci-engine';

/** Which Stockfish build runs with this many threads. */
export const buildFor = (threads: number): EngineBuild => (threads > 1 ? 'stockfish-18-lite' : 'stockfish-18-lite-single');

export class BrowserEngine extends UciEngine {
  readonly threads: number;

  /** `code` is the build's WebAssembly, already on this device (engine-files.ts). */
  constructor(code: Blob, options: UciEngineOptions) {
    const address = URL.createObjectURL(code);
    // Stockfish takes the address of its WebAssembly from the fragment, and public/engine-worker.js its build from the name.
    const worker = new Worker(`/engine-worker.js#${encodeURIComponent(address)}`, { name: buildFor(options.threads) });
    super(
      {
        send: (cmd) => worker.postMessage(cmd),
        listen: (handler) => {
          worker.onmessage = (e: MessageEvent) => handler(String(e.data));
        },
        onError: (handler) => {
          worker.onerror = (e: ErrorEvent) => {
            e.preventDefault();
            handler(new Error(e.message || 'The Engine could not load.'));
          };
        },
        close: () => worker.terminate(),
      },
      // A failed search thread can answer readyok and then hang on its first
      // move. Detect it during startup so the single-thread fallback can run.
      { ...options, probeSearch: options.threads > 1 },
    );
    this.threads = options.threads;
    const release = () => URL.revokeObjectURL(address);
    this.whenReady().then(release, release);
  }
}
