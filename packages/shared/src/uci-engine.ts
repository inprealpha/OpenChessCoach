// Drives any Stockfish build over the UCI protocol: the WebAssembly Worker in the browser and the
// same builds under Node on the backend (ADR 0007), so both grade a position the same way.
import { legalMoves, playLine } from './chess.ts';
import { AnalysisCollector, EngineCancelled, type AnalyseOptions, type Analysis, type Engine, type PlayOptions } from './engine.ts';
import { findThreat, type Threat } from './threat.ts';

interface Job {
  run: () => void;
  cancel: () => void;
}

export interface UciTransport {
  send(cmd: string): void;
  /** Registers the handler for every line the Engine prints. */
  listen(handler: (line: string) => void): void;
  /** Registers the handler for a transport that fails, for example a Worker that can't load. */
  onError?(handler: (error: Error) => void): void;
  close(): void;
}

export interface UciEngineOptions {
  threads: number;
  /** Reset the Engine's memory before every search so results repeat exactly (verify mode). */
  deterministic: boolean;
  /** How long the Engine may take to start before it counts as failed. */
  startTimeoutMs?: number;
  /** Some browsers only report a failed search thread on the first actual search. */
  probeSearch?: boolean;
}

/** The Engine could not be started, for example because the browser refused its memory. */
export class EngineStartError extends Error {}

export class UciEngine implements Engine {
  private readonly transport: UciTransport;
  private readonly ready: Promise<void>;
  private listener: ((line: string) => void) | undefined;
  private queue: Job[] = [];
  private busy = false;
  private stopSent = false;
  private reproducible = false;
  protected readonly options: UciEngineOptions;

  constructor(transport: UciTransport, options: UciEngineOptions) {
    this.transport = transport;
    this.options = options;
    transport.listen((line) => this.listener?.(line));
    this.ready = new Promise((resolve, reject) => {
      let probe = options.probeSearch;
      const timer = setTimeout(() => reject(new EngineStartError('The Engine did not start in time.')), options.startTimeoutMs ?? 30_000);
      transport.onError?.((error) => {
        clearTimeout(timer);
        reject(new EngineStartError(error.message));
      });
      this.listener = (line) => {
        if (line === 'uciok') {
          if (options.threads > 1) this.send(`setoption name Threads value ${options.threads}`);
          this.send('setoption name Hash value 16');
          this.send('isready');
        }
        if (probe && line === 'readyok') {
          this.send('position startpos');
          this.send('go depth 4');
        } else if (probe && line.startsWith('bestmove ')) {
          probe = false;
          this.send('ucinewgame');
          this.send('isready');
        } else if (line === 'readyok') {
          clearTimeout(timer);
          this.listener = undefined;
          resolve();
        }
      };
      this.send('uci');
    });
    // Callers see a failed start through whenReady() or their own search.
    this.ready.catch(() => undefined);
  }

  /** Resolves once the Engine answers, or rejects with an EngineStartError. */
  whenReady(): Promise<void> {
    return this.ready;
  }

  private send(cmd: string): void {
    this.transport.send(cmd);
  }

  private enqueue(job: Job): void {
    this.queue.push(job);
    this.pump();
  }

  private pump(): void {
    if (this.busy) return;
    const job = this.queue.shift();
    if (!job) return;
    this.busy = true;
    job.run();
  }

  private done(): void {
    this.busy = false;
    this.stopSent = false;
    this.pump();
  }

  private requestStop(): void {
    if (!this.busy || this.stopSent) return;
    this.stopSent = true;
    this.send('stop');
  }

  // Change options only when the job reaches the front of the queue. An
  // ordinary search after a comparison should not inherit its restricted line.
  private prepare(options?: AnalyseOptions): void {
    const reproducible = options?.reproducible ?? false;
    // Clear before resizing. Stockfish's WASM workers can hang if asked to
    // clear a newly expanded thread pool while its threads are starting.
    if (this.options.deterministic || options?.clearHash || reproducible || this.reproducible) this.send('ucinewgame');
    if (this.options.threads > 1 && this.reproducible !== reproducible) {
      this.send(`setoption name Threads value ${reproducible ? 1 : this.options.threads}`);
    }
    this.reproducible = reproducible;
  }

  async analyse(fen: string, options: AnalyseOptions, onProgress?: (partial: Analysis) => void): Promise<Analysis> {
    await this.ready;
    const { signal, history, searchMoves } = options;
    if (signal?.aborted) throw new EngineCancelled();
    // Validate before queueing. A malformed restriction can start a search of
    // all moves, a misleading result when grading one particular reply.
    if (history) {
      const line = playLine(history.startFen, history.moves);
      if (line.length !== history.moves.length || (line.at(-1)?.fenAfter ?? history.startFen) !== fen ||
        line.some((move, i) => move.uci !== history.moves[i])) throw new Error('The history does not reach the requested position.');
    }
    if (searchMoves) {
      const legal = legalMoves(fen);
      if (!searchMoves.length || !searchMoves.every((uci) => legal.includes(uci))) throw new Error('Expected legal moves to analyse.');
    }
    const position = positionCommand(fen, history);
    const go = goCommand(options) + (searchMoves ? ' searchmoves ' + searchMoves.join(' ') : '');
    return new Promise((resolve, reject) => {
      const collector = new AnalysisCollector(fen);
      let running = false;
      const job: Job = {
        run: () => {
          running = true;
          this.listener = (line) => {
            if (collector.push(line) && onProgress && !this.stopSent && !signal?.aborted) onProgress(collector.snapshot());
            if (line.startsWith('bestmove')) {
              this.listener = undefined;
              signal?.removeEventListener('abort', onAbort);
              if (signal?.aborted || (this.reproducible && this.stopSent)) reject(new EngineCancelled());
              else resolve(collector.snapshot());
              this.done();
            }
          };
          this.prepare(options);
          this.send(`setoption name MultiPV value ${options.multiPv}`);
          this.send(position);
          this.send(go);
        },
        cancel: () => {
          signal?.removeEventListener('abort', onAbort);
          if (options.reproducible) reject(new EngineCancelled());
          else resolve(collector.snapshot());
        },
      };
      // Not started: leave the queue. Running: stop it, and its bestmove rejects it.
      const onAbort = () => {
        if (running) {
          this.requestStop();
          return;
        }
        const at = this.queue.indexOf(job);
        if (at >= 0) this.queue.splice(at, 1);
        reject(new EngineCancelled());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.enqueue(job);
    });
  }

  async bestMove(fen: string, options: PlayOptions): Promise<string> {
    await this.ready;
    return new Promise((resolve, reject) => {
      this.enqueue({
        run: () => {
          this.listener = (line) => {
            if (line.startsWith('bestmove')) {
              this.listener = undefined;
              const move = line.split(' ')[1];
              this.send('setoption name Skill Level value 20');
              this.done();
              if (move && move !== '(none)') resolve(move);
              else reject(new Error('The Engine has no move in this position.'));
            }
          };
          this.prepare();
          this.send('setoption name MultiPV value 1');
          this.send(`setoption name Skill Level value ${options.skill}`);
          this.send(positionCommand(fen, options.history));
          this.send(options.depth ? `go depth ${options.depth}` : `go movetime ${options.movetime ?? 300}`);
        },
        cancel: () => reject(new Error('cancelled')),
      });
    });
  }

  /** The opponent's threat, from two searches at these options: the position, and the position after a null move (one line). */
  threat(fen: string, options: Omit<AnalyseOptions, 'history' | 'searchMoves'>): Promise<Threat | undefined> {
    return findThreat((f, multiPv) => this.analyse(f, multiPv ? { ...options, multiPv } : options), fen);
  }

  /** A stopped comparison rejects. Ordinary analysis returns what was found so far. */
  stop(): void {
    for (const job of this.queue.splice(0)) job.cancel();
    this.requestStop();
  }

  dispose(): void {
    this.transport.close();
  }
}

/** The position to play from: the game from its start, when known, so the Engine sees repetitions. */
function positionCommand(fen: string, history: PlayOptions['history']): string {
  return history?.moves.length ? `position fen ${history.startFen} moves ${history.moves.join(' ')}` : `position fen ${fen}`;
}

function goCommand(o: AnalyseOptions): string {
  if (o.depth) return `go depth ${o.depth}`;
  if (o.nodes) return `go nodes ${o.nodes}`;
  return `go movetime ${o.movetime ?? 1000}`;
}
