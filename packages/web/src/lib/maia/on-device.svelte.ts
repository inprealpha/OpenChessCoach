// Maia-3 on this device, so a rated opponent plays like a person without the desktop too. The desktop
// gives the model once (5 MB), and the browser keeps it beside the Engine.
import { canRunMaia } from '@chess-coach/shared/maia/network';
import type { MaiaQuestion } from '@chess-coach/shared/maia/maia';
import { PACKED_BYTES, PACKED_NAME } from '@chess-coach/shared/maia/weights';
import { api } from '../api.svelte.ts';
import type { Answered, Asked } from './maia-worker.ts';

/** Not under the app's own prefix: the service worker clears away what it doesn't know there. */
const CACHES = 'maia-';
const CACHE = `${CACHES}${PACKED_NAME}`;
const FILE = '/api/maia';

/** When to ask again for a model the desktop doesn't have yet: it downloads its own just after its first start. */
const ASK_AGAIN_MS = [10_000, 60_000, 5 * 60_000, 30 * 60_000];

class MaiaOnDevice {
  /** Whether the model is kept on this device and works here. */
  ready = $state(false);
  private worker: Promise<Worker> | undefined;
  private waiting = new Map<number, (chances: ReadonlyMap<string, number> | undefined) => void>();
  private nextId = 1;

  /** Has the model kept here, fetched from the desktop unless it already is. Never fails: without it, others play. */
  async keep(): Promise<void> {
    // Browsers give storage only to https pages and to the desktop itself, as with the Engine.
    if (!('caches' in globalThis) || !canRunMaia()) return;
    for (const wait of [...ASK_AGAIN_MS, 0]) {
      await this.find().catch(() => undefined);
      if (this.ready || !wait) return;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  private async find(): Promise<void> {
    const cache = await caches.open(CACHE);
    if (!(await cache.match(FILE))) {
      await api.whenOnline();
      const file = await api.download(FILE);
      if (file?.size !== PACKED_BYTES) return;
      await cache.put(FILE, new Response(file));
      for (const name of await caches.keys()) if (name.startsWith(CACHES) && name !== CACHE) await caches.delete(name);
    }
    this.ready = true;
  }

  /** Starts it before it is needed: loading takes a second or two on a slow phone. */
  start(): void {
    if (!this.ready) return;
    this.worker ??= this.load();
    this.worker.catch(() => this.fail());
  }

  private async load(): Promise<Worker> {
    const file = await (await caches.open(CACHE)).match(FILE);
    if (!file) throw new Error('This device no longer has the model.');
    const model = await file.arrayBuffer();
    const worker = new Worker(new URL('./maia-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Answered>) => {
      this.waiting.get(data.id)?.(data.chances && new Map(data.chances));
      this.waiting.delete(data.id);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      this.fail();
    };
    worker.postMessage(model, [model]);
    return worker;
  }

  /** How likely each move is, the likeliest first; undefined when Maia-3 isn't on this device or fails. */
  async chances(question: MaiaQuestion): Promise<ReadonlyMap<string, number> | undefined> {
    this.start();
    const worker = await this.worker?.catch(() => undefined);
    if (!worker) return undefined;
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      worker.postMessage({ id, question } satisfies Asked);
    });
  }

  /** Gives its memory back; the next question starts it again. */
  stop(): void {
    void this.worker?.then((w) => w.terminate(), () => undefined);
    this.worker = undefined;
    for (const answer of this.waiting.values()) answer(undefined);
    this.waiting.clear();
  }

  /** It doesn't work here: others play until the app is opened again. */
  private fail(): void {
    this.ready = false;
    this.stop();
  }
}

export const maiaOnDevice = new MaiaOnDevice();
