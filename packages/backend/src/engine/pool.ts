// Several single-threaded Engines side by side for the desktop's work: each searches its
// own position, so a whole game is graded several positions at a time, and a position gets the same
// evaluation whatever was searched before it. What the Player waits for goes first. The games nobody
// waits for get only some of the Engines, so a try or a Hint is as quick while they are looked through,
// and a laptop doesn't get hot and loud: a Player's first 300 games take it a quarter of an hour or more.
import { fork, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { EngineCancelled, MOST_NODES, type AnalyseOptions, type Analysis, type Engine, type Waiting } from '@chess-coach/shared/engine';
import { findThreat, type Threat } from '@chess-coach/shared/threat';

interface Job {
  fen: string;
  options: Omit<AnalyseOptions, 'signal' | 'waiting'>;
  waiting: Waiting;
  signal: AbortSignal | undefined;
  /** An Engine ended while it searched this. */
  lost?: boolean;
  resolve: (a: Analysis) => void;
  reject: (err: unknown) => void;
}

/** Whose search goes first. */
const ORDER: readonly Waiting[] = ['player', 'review', 'picture', 'nobody'];
/** Work in the background, which leaves half of the processor alone. */
const inBackground = (w: Waiting) => w === 'picture' || w === 'nobody';

type Reply = { ready: true } | { analysis: Analysis } | { failed: string };

/** How long the Engines stay after the last search. */
const REST_MS = 5 * 60_000;

/** In the npm package the worker is a bundle beside this one (scripts/build.ts). */
const WORKER = ['./pool-worker.js', './pool-worker.ts'].map((file) => fileURLToPath(new URL(file, import.meta.url))).find((path) => existsSync(path))!;

/** An Engine's process ended before it answered, for instance because the system was out of memory. */
class EngineLost extends Error {}

/** The next message from an Engine's process, or an error if it ends first. While it is awaited, it keeps the app running. */
function reply(worker: ChildProcess): Promise<Reply> {
  return new Promise((resolve, reject) => {
    worker.channel?.ref();
    const settle = (then: () => void) => {
      worker.off('message', onMessage).off('exit', onExit).off('error', onExit);
      worker.channel?.unref();
      then();
    };
    const onMessage = (msg: unknown) => settle(() => resolve(msg as Reply));
    const onExit = (why: unknown) => settle(() => reject(new EngineLost(`The Engine stopped (${why instanceof Error ? why.message : String(why)}).`)));
    worker.on('message', onMessage).on('exit', onExit).on('error', onExit);
  });
}

export class EnginePool implements Engine {
  /** How many positions it searches at a time. */
  readonly lanes: number;
  /** How many of them can be ones nobody waits for. */
  private readonly background: number;
  private readonly restMs: number;
  private queue: Job[] = [];
  private readonly idle: ChildProcess[] = [];
  private readonly searching = new Map<ChildProcess, Waiting>();
  private readonly starting = new Set<ChildProcess>();
  private resting: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  private constructor(lanes: number, background: number, restMs: number) {
    this.lanes = lanes;
    this.background = background;
    this.restMs = restMs;
  }

  /**
   * A pool of up to `lanes` Engines. The first starts now, and this rejects if it can't;
   * the others start with the work, and all of them end after a while without any, as each takes
   * about 200 MB.
   */
  static async start(lanes: number, background = lanes, restMs = REST_MS): Promise<EnginePool> {
    const pool = new EnginePool(lanes, background, restMs);
    await pool.add();
    return pool;
  }

  /**
   * The desktop's own. While somebody waits, it leaves one core to the page. A system counts most cores
   * twice, so a quarter of what it counts is half of the processor.
   */
  static forDesktop(cores = availableParallelism()): Promise<EnginePool> {
    const upTo4 = (n: number) => Math.max(1, Math.min(4, Math.floor(n)));
    return EnginePool.start(upTo4(cores - 1) + 1, upTo4(cores / 4));
  }

  private async add(): Promise<void> {
    const worker = fork(WORKER, { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    worker.unref();
    // One that ends while it waits is not asked again.
    worker.once('exit', () => {
      const at = this.idle.indexOf(worker);
      if (at >= 0) this.idle.splice(at, 1);
    });
    this.starting.add(worker);
    try {
      const first = await reply(worker);
      if ('failed' in first) throw new Error(first.failed);
      this.idle.push(worker);
    } catch (err) {
      worker.kill();
      throw err;
    } finally {
      this.starting.delete(worker);
    }
    this.pump();
  }

  analyse(fen: string, { signal, waiting = 'player', ...options }: AnalyseOptions): Promise<Analysis> {
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, options, waiting, signal, resolve, reject });
      this.pump();
    });
  }

  hurry(fen: string, multiPv: number, waiting: Waiting): void {
    for (const job of this.queue) {
      if (job.fen === fen && job.options.multiPv === multiPv && ORDER.indexOf(waiting) < ORDER.indexOf(job.waiting)) job.waiting = waiting;
    }
    this.pump();
  }

  /** The jobs that can be searched now, in their order. */
  private due(): Job[] {
    const free = this.lanes - this.searching.size;
    let background = this.background - [...this.searching.values()].filter(inBackground).length;
    return ORDER.flatMap((w) => this.queue.filter((job) => job.waiting === w))
      .filter((job) => !inBackground(job.waiting) || background-- > 0)
      .slice(0, free);
  }

  private pump(): void {
    clearTimeout(this.resting);
    this.queue = this.queue.filter((job) => {
      if (job.signal?.aborted) job.reject(new EngineCancelled());
      return !job.signal?.aborted;
    });
    const due = this.due();
    for (const job of due.splice(0, this.idle.length)) {
      this.queue.splice(this.queue.indexOf(job), 1);
      void this.run(this.idle.pop()!, job).then(job.resolve, (err: unknown) => {
        // Another Engine searches it once more, so a Review doesn't fail with one of them. Only once: the position itself may be what ends it.
        if (!(err instanceof EngineLost) || job.lost || this.disposed) return job.reject(err);
        this.queue.unshift({ ...job, lost: true });
        this.pump();
      });
    }
    for (let i = this.starting.size; i < due.length; i++) {
      void this.add().catch((err: unknown) => {
        // The Engines that did start do the work. Without any, nobody would.
        if (!this.starting.size && !this.searching.size) for (const job of this.queue.splice(0)) job.reject(err);
      });
    }
    if (!this.queue.length && !this.searching.size) this.resting = setTimeout(() => this.rest(), this.restMs).unref();
  }

  /** An Engine's process ends when it is disconnected. */
  private rest(): void {
    for (const worker of this.idle.splice(0)) worker.disconnect();
  }

  private async run(worker: ChildProcess, { fen, options, waiting, signal }: Job): Promise<Analysis> {
    const stop = () => worker.send('stop');
    signal?.addEventListener('abort', stop, { once: true });
    this.searching.set(worker, waiting);
    try {
      const answer = reply(worker);
      worker.send({ fen, options: { nodes: MOST_NODES, ...options } });
      const msg = await answer;
      this.idle.push(worker);
      if (signal?.aborted) throw new EngineCancelled();
      if ('analysis' in msg) return msg.analysis;
      throw new Error('failed' in msg ? msg.failed : 'The Engine gave no answer.');
    } finally {
      this.searching.delete(worker);
      signal?.removeEventListener('abort', stop);
      // One that ended is not among the idle, so the next search starts another. Not at once: a Review
      // asks for its next position when it has this one, and would find the background in its place.
      setImmediate(() => this.pump());
    }
  }

  bestMove(): Promise<string> {
    return Promise.reject(new Error('The desktop’s Engine doesn’t play games.'));
  }

  threat(fen: string, options: AnalyseOptions): Promise<Threat | undefined> {
    return findThreat((f, multiPv) => this.analyse(f, multiPv ? { ...options, multiPv } : options), fen);
  }

  stop(): void {
    for (const job of this.queue.splice(0)) job.reject(new EngineCancelled());
    for (const worker of this.searching.keys()) worker.send('stop');
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.resting);
    for (const job of this.queue.splice(0)) job.reject(new EngineCancelled());
    for (const worker of [...this.idle.splice(0), ...this.searching.keys(), ...this.starting]) worker.kill();
  }
}
