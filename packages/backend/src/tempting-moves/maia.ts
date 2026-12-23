// Maia-3 on this desktop, from the downloaded model file. The network itself and its input are shared
// with the browser (packages/shared/src/maia).
import { maiaChances } from '@chess-coach/shared/maia/maia';
import { MaiaNetwork } from '@chess-coach/shared/maia/network';
import { weightsOfOnnx } from '@chess-coach/shared/maia/weights';
import { DEFAULT_RATING, type TemptingMoves, type TemptingMovesPort, type TemptingMovesRequest } from './port.ts';

export class MaiaTemptingMoves implements TemptingMovesPort {
  readonly name = 'maia' as const;
  private readonly network: MaiaNetwork;

  /** `model` is the downloaded file's bytes. */
  constructor(model: Uint8Array) {
    this.network = new MaiaNetwork(weightsOfOnnx(model));
  }

  async suggest({ signal, rating = DEFAULT_RATING, opponentRating, startFen, moves, count = 3 }: TemptingMovesRequest): Promise<TemptingMoves> {
    signal?.throwIfAborted();
    // Each guess takes about 35 ms: whatever else the desktop has to answer goes first.
    await new Promise((resolve) => setImmediate(resolve));
    signal?.throwIfAborted();
    const probabilities = maiaChances(this.network, { startFen, moves, rating, opponentRating });
    return { moves: [...probabilities.keys()].slice(0, count), probabilities };
  }
}
