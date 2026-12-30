/** An answer that is being written, or was. */
interface Shared<T> {
  answer: Promise<T>;
  /** Set once it is there. */
  done?: T;
  /** How many wait for it. */
  waiting: number;
  stop: AbortController;
}

/**
 * Answers that more than one may ask for: whoever asks while one is being written waits for the same, and it is
 * stopped once nobody waits. The newest `keep` stay.
 */
export class SharedAnswers<T> {
  private readonly answers = new Map<string, Shared<T>>();
  private readonly keep: number;

  constructor(keep: number) {
    this.keep = keep;
  }

  /** The answer, if it is there already. */
  known(key: string): T | undefined {
    return this.answers.get(key)?.done;
  }

  async get(key: string, signal: AbortSignal | undefined, write: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const shared = this.answers.get(key) ?? this.start(key, write);
    shared.waiting++;
    let leave: () => void = () => undefined;
    try {
      signal?.throwIfAborted();
      return await Promise.race([shared.answer, new Promise<never>((_, fail) => {
        leave = () => fail(signal!.reason);
        signal?.addEventListener('abort', leave, { once: true });
      })]);
    } finally {
      signal?.removeEventListener('abort', leave);
      if (--shared.waiting === 0 && shared.done === undefined) {
        this.forget(key, shared);
        shared.stop.abort();
      }
    }
  }

  private start(key: string, write: (signal: AbortSignal) => Promise<T>): Shared<T> {
    const stop = new AbortController();
    const shared: Shared<T> = { answer: write(stop.signal), waiting: 0, stop };
    this.answers.set(key, shared);
    shared.answer.then((answer) => {
      shared.done = answer;
      for (const [old, { done }] of this.answers) {
        if (this.answers.size <= this.keep) break;
        if (done !== undefined) this.answers.delete(old);
      }
    }, () => this.forget(key, shared));
    return shared;
  }

  private forget(key: string, shared: Shared<T>): void {
    if (this.answers.get(key) === shared) this.answers.delete(key);
  }
}
