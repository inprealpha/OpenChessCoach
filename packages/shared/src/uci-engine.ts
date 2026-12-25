// Drives any Stockfish build over the UCI protocol: the WebAssembly Worker in the browser and the
// same builds under Node on the backend (ADR 0007), so both grade a position the same way.
import { AnalysisCollector, EngineCancelled, type AnalyseOptions, type Analysis, type Engine, type PlayOptions } from './engine.ts';
import { findThreat, type Threat } from './threat.ts';

// With half the pieces gone, especially in pawn endings, a warm multithreaded
// search can rate two winning continuations thousands of centipawns apart.
// Use the same fresh, single-thread searches as the Course checks. Keep the
// usual grade thresholds, including for an underpromotion that drops the win.
function sparse(fen: string): boolean {
  return (fen.split(' ')[0]?.match(/[prnbqk]/gi)?.length ?? 32) <= 16;
}

interface Job {
  run: () => void;
  cancel: () => void;
  fail: (error: Error) => void;
}

export interface UciTransport {
  send(cmd: string): void;
  /** Registers the handler for every line the Engine prints. */
  listen(handler: (line: string) => void): void;
  /** Registers the handler for a transport that fails: a Worker that can't load, or an Engine that crashes in a search. */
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

/** The Engine crashed after it had started, so this one never answers again. The same search can work in a new one. */
export class EngineCrashed extends Error {}

export class UciEngine implements Engine {
  private readonly transport: UciTransport;
  private readonly ready: Promise<void>;
  private listener: ((line: string) => void) | undefined;
  private queue: Job[] = [];
  private running: Job | undefined;
  private crashed: EngineCrashed | undefined;
  private activeThreads: number;
  protected readonly options: UciEngineOptions;

  constructor(transport: UciTransport, options: UciEngineOptions) {
    this.transport = transport;
    this.options = options;
    this.activeThreads = options.threads;
    transport.listen((line) => this.listener?.(line));
    this.ready = new Promise((resolve, reject) => {
      let probe = options.probeSearch;
      const timer = setTimeout(() => reject(new EngineStartError('The Engine did not start in time.')), options.startTimeoutMs ?? 30_000);
      transport.onError?.((error) => {
        clearTimeout(timer);
        reject(new EngineStartError(error.message));
        this.crash(error);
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
    if (this.crashed) {
      job.fail(this.crashed);
      return;
    }
    this.queue.push(job);
    this.pump();
  }

  private pump(): void {
    if (this.running) return;
    this.running = this.queue.shift();
    this.running?.run();
  }

  private done(): void {
    this.running = undefined;
    this.pump();
  }

  /** Nobody waits for an answer that can't come: every search fails, and so does each one asked for later. */
  private crash({ message }: Error): void {
    this.crashed ??= new EngineCrashed(message);
    this.listener = undefined;
    const jobs = [...(this.running ? [this.running] : []), ...this.queue.splice(0)];
    this.running = undefined;
    for (const job of jobs) job.fail(this.crashed);
  }

  /** Called only inside a queued job. Normal play keeps the configured threads. */
  private prepareSearch(stable: boolean): void {
    const threads = stable ? 1 : this.options.threads;
    if (threads !== this.activeThreads) {
      this.send(`setoption name Threads value ${threads}`);
      this.activeThreads = threads;
    }
    if (stable || this.options.deterministic) this.send('ucinewgame');
  }

  async analyse(fen: string, options: AnalyseOptions, onProgress?: (partial: Analysis) => void): Promise<Analysis> {
    await this.ready;
    const { signal } = options;
    if (signal?.aborted) throw new EngineCancelled();
    return new Promise((resolve, reject) => {
      const collector = new AnalysisCollector(fen);
      let running = false;
      const job: Job = {
        run: () => {
          running = true;
          this.listener = (line) => {
            if (collector.push(line) && onProgress) onProgress(collector.snapshot());
            if (line.startsWith('bestmove')) {
              this.listener = undefined;
              signal?.removeEventListener('abort', onAbort);
              if (signal?.aborted) reject(new EngineCancelled());
              else resolve(collector.snapshot());
              this.done();
            }
          };
          this.prepareSearch(sparse(fen));
          this.send(`setoption name MultiPV value ${options.multiPv}`);
          this.send(`position fen ${fen}`);
          this.send(goCommand(options));
        },
        cancel: () => resolve(collector.snapshot()),
        fail: (error) => {
          signal?.removeEventListener('abort', onAbort);
          reject(error);
        },
      };
      // Not started: leave the queue. Running: stop it, and its bestmove rejects it.
      const onAbort = () => {
        if (running) {
          this.send('stop');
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
          this.prepareSearch(false);
          // A weakened Engine must not read what a deep search of the same position left in memory:
          // grading the Player's move has just made one, and with it depth 1 plays far above its level.
          if (!this.options.deterministic && options.skill < 20) this.send('setoption name Clear Hash');
          this.send('setoption name MultiPV value 1');
          this.send(`setoption name Skill Level value ${options.skill}`);
          this.send(positionCommand(fen, options.history));
          this.send(options.depth ? `go depth ${options.depth}` : `go movetime ${options.movetime ?? 300}`);
        },
        cancel: () => reject(new Error('cancelled')),
        fail: reject,
      });
    });
  }

  /** The opponent's threat, from two searches at these options: the position, and the position after a null move (one line). */
  threat(fen: string, options: AnalyseOptions): Promise<Threat | undefined> {
    return findThreat((f, multiPv) => this.analyse(f, multiPv ? { ...options, multiPv } : options), fen);
  }

  /** Stops the current search; its result resolves with what was found so far. Queued work is dropped. */
  stop(): void {
    for (const job of this.queue.splice(0)) job.cancel();
    if (this.running) this.send('stop');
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
  if (o.depth) return `go depth ${o.depth}${o.nodes ? ` nodes ${o.nodes}` : ''}`;
  if (o.nodes) return `go nodes ${o.nodes}`;
  return `go movetime ${o.movetime ?? 1000}`;
}
