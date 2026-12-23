// Predictions never leave the desktop. Maia-3 starts once the model passes its checksum.
// A download or inference failure leaves the main Coach request usable without predictions.
import type { TemptingMovesStatus } from '@chess-coach/shared/protocol';
import type { ModelDownloader } from './download.ts';
import { FakeTemptingMoves } from './fake.ts';
import { packWeights, weightsOfOnnx } from '@chess-coach/shared/maia/weights';
import { MaiaTemptingMoves } from './maia.ts';
import type { TemptingMoves, TemptingMovesPort, TemptingMovesRequest } from './port.ts';

export interface TemptingMovesResult extends TemptingMoves {
  source: TemptingMovesStatus['source'];
  /** Higher-level top moves ordered by their increase in probability, not their strength. */
  moreLikely?: string[];
  /** How long the guess took, for the Coach call log. */
  ms: number;
}

export interface LocalModel {
  downloader: ModelDownloader;
  /** Loads the checked model file; by default Maia-3. */
  load?: (model: Uint8Array) => Promise<TemptingMovesPort>;
}

export interface TemptingMovesOptions {
  /** Maia-3 on this desktop, once its model is downloaded. Absent in verify mode and tests. */
  local?: LocalModel;
  /** An injected local model for evaluation or the fake for tests. Never a remote provider. */
  model?: TemptingMovesPort;
  log?: (line: string) => void;
}

export class TemptingMovesService {
  private readonly local: LocalModel | undefined;
  private readonly model: TemptingMovesPort | undefined;
  private readonly log: (line: string) => void;
  private maia: Promise<TemptingMovesPort> | undefined;
  private broken = false;

  constructor(options: TemptingMovesOptions) {
    this.local = options.local;
    this.model = options.model;
    this.log = options.log ?? (() => {});
  }

  /** Verify mode's and the tests' service: the fixed fake, no model and no network. */
  static fake(fake = new FakeTemptingMoves()): TemptingMovesService {
    return new TemptingMovesService({ model: fake });
  }

  /** Starts the model download in the background, when this service has a local model. */
  start(): void {
    this.local?.downloader.start();
  }

  async retry(): Promise<TemptingMovesStatus> {
    if (this.local && this.status().model === 'failed') {
      await this.local.downloader.attempt();
      this.broken = false;
      try {
        await this.ready();
      } catch (err) {
        this.switchOff(err);
      }
    }
    return this.status();
  }

  async suggest(req: TemptingMovesRequest, compare = false): Promise<TemptingMovesResult> {
    const started = Date.now();
    try {
      const model = this.model ?? await this.ready();
      if (model) {
        const { moves, probabilities } = await model.suggest(req);
        const moreLikely = compare && probabilities && req.rating
          ? await this.compare(model, probabilities, { ...req, rating: req.rating + 300, opponentRating: req.opponentRating ?? req.rating })
          : [];
        return { moves, source: model.name, ms: Date.now() - started, ...(moreLikely.length ? { moreLikely } : {}) };
      }
    } catch (err) {
      if (req.signal?.aborted) throw err;
      this.switchOff(err);
    }
    return { moves: [], source: 'off', ms: Date.now() - started };
  }

  private async compare(model: TemptingMovesPort, baseline: ReadonlyMap<string, number>, higher: TemptingMovesRequest): Promise<string[]> {
    try {
      const { moves, probabilities } = await model.suggest(higher);
      if (!probabilities) return [];
      return moves
        .map((uci) => ({ uci, gain: probabilities.get(uci)! - baseline.get(uci)! }))
        .filter(({ gain }) => gain >= 0.02) // Ignore shifts under two percentage points.
        .sort((a, b) => b.gain - a.gain)
        .map(({ uci }) => uci);
    } catch (err) {
      if (higher.signal?.aborted) throw err;
      // Keep the first prediction when the rating comparison fails.
      this.log('Maia-3 comparison unavailable; keeping the original tempting moves.');
      return [];
    }
  }

  status(): TemptingMovesStatus {
    if (!this.local) return { source: this.model?.name ?? 'off', model: 'off', detail: this.model?.name === 'fake' ? 'verify mode uses fixed moves' : 'no local model' };
    const model = this.local.downloader.state();
    if (this.broken) return { source: 'off', model: 'failed', detail: 'Maia-3 could not load or answer. Check the model file and try again.' };
    return { source: model.model === 'ready' ? 'maia' : 'off', ...model };
  }

  async close(): Promise<void> {
    await this.local?.downloader.stop();
  }

  /** The model packed for a phone, once it is downloaded (packages/shared/src/maia/weights.ts). */
  packedModel(): Uint8Array | undefined {
    if (this.status().source !== 'maia' || !this.local) return undefined;
    return packWeights(weightsOfOnnx(this.local.downloader.readModel()));
  }

  /**
   * What people would play, most likely first, with the share of them who would (ADR 0025). Empty
   * without a model, or when it fails.
   */
  async shares(req: TemptingMovesRequest): Promise<{ uci: string; share: number }[]> {
    try {
      const model = this.model ?? await this.ready();
      if (!model) return [];
      const { moves, probabilities } = await model.suggest(req);
      // The fake has an order but no shares.
      return moves.map((uci, i) => ({ uci, share: probabilities ? probabilities.get(uci) ?? 0 : 1 / (i + 2) }));
    } catch (err) {
      if (req.signal?.aborted) throw err;
      this.switchOff(err);
      return [];
    }
  }

  /** Practice must never start a remote guess, even if the local model fails mid-request.
   * A picker with an instant fallback can also skip loading the model from disk. */
  async suggestMaia(req: TemptingMovesRequest, options?: { skipColdStart: boolean }): Promise<TemptingMoves | undefined> {
    if (options?.skipColdStart && !this.maia) return undefined;
    try {
      const maia = await this.ready();
      if (maia) return await maia.suggest(req);
    } catch (err) {
      if (req.signal?.aborted) throw err;
      this.switchOff(err);
    }
    return undefined;
  }

  /** Maia-3, loaded on first use once its model file is ready; undefined until then. */
  private ready(): Promise<TemptingMovesPort> | undefined {
    if (!this.local || this.broken || this.local.downloader.state().model !== 'ready') return undefined;
    const { downloader } = this.local;
    const load = this.local.load ?? (async (model: Uint8Array) => new MaiaTemptingMoves(model));
    this.maia ??= load(downloader.readModel()).then((model) => {
      if (model.name !== 'maia') throw new Error('Expected a local Maia-3 model');
      return model;
    });
    return this.maia;
  }

  private switchOff(err: unknown): void {
    this.broken = true;
    this.maia = undefined;
    this.log(`Maia-3 failed. Continuing without move predictions. Retry in Settings. ${err instanceof Error ? err.message : String(err)}`);
  }
}
