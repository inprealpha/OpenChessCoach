// Made-up weights for Maia-3's network, so its arithmetic is tested where the real model isn't downloaded.
import { SHAPES, type Weights } from '../src/maia/weights.ts';

/** The same made-up weights every time, from a small random number generator. */
export function madeUpWeights(): Weights {
  let state = 7;
  const random = () => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647;
    return state / 2147483647 - 0.5;
  };
  return new Map(SHAPES.map(([name, rows, columns]) => [name, Float32Array.from({ length: rows * columns }, () => (rows > 1 ? 0.3 : 1.5) * random() + (rows === 1 && name.includes('norm') && !name.includes('bias') ? 1 : 0))]));
}

/** Weights that make every legal move equally likely, so the first one listed is played. */
export const evenWeights = (): Weights => new Map(SHAPES.map(([name, rows, columns]) => [name, new Float32Array(rows * columns)]));
