// Maia-3 as the desktop and the phone run it. The real model is tested against the original in
// packages/backend/test/tempting-moves.test.ts, on machines that have it; here the arithmetic is.
import { describe, expect, it } from 'vitest';
import { compileMultiply } from '../scripts/build-multiply.ts';
import { INITIAL_FEN } from '../src/chess.ts';
import { gamePositions, maiaChances, maiaMoveIndex, maiaPlanes } from '../src/maia/maia.ts';
import { MULTIPLY_WASM } from '../src/maia/multiply.ts';
import { canRunMaia, MaiaNetwork, PLANES } from '../src/maia/network.ts';
import { PACKED_BYTES, packWeights, SHAPES, unpackWeights } from '../src/maia/weights.ts';
import { evenWeights, madeUpWeights } from './maia-weights.ts';

describe("Maia-3's input and output", () => {
  it('numbers moves from the side to move, with promotions after the 4,096 plain moves', () => {
    expect(maiaMoveIndex('e2e4', false)).toBe(12 * 64 + 28);
    // Black's e7e5 is White's e2e4 on the mirrored board.
    expect(maiaMoveIndex('e7e5', true)).toBe(12 * 64 + 28);
    expect(maiaMoveIndex('e1g1', false)).toBe(4 * 64 + 6);
    expect(maiaMoveIndex('a7a8q', false)).toBe(4096);
    expect(maiaMoveIndex('h2h1n', true)).toBe(4351);
  });

  it('encodes the last 8 positions, each from its own side to move, the first repeated', () => {
    const input = maiaPlanes(gamePositions(INITIAL_FEN, ['e2e4']));
    expect(input).toHaveLength(64 * PLANES);
    const at = (square: number, slot: number, plane: number) => input[square * PLANES + slot * 12 + plane];
    // Slots 0–6 repeat the start position, White to move: White's rook on a1 is the mover's rook.
    for (let slot = 0; slot < 7; slot++) expect(at(0, slot, 3)).toBe(1);
    // Slot 7 is after 1. e4, Black to move, mirrored: Black's rook on a8 is on a1, as the mover's;
    // White's pawn on e4 (28) is on e5 (36), as the opponent's.
    expect(at(0, 7, 3)).toBe(1);
    expect(at(36, 7, 6)).toBe(1);
    expect(at(28, 7, 0)).toBe(0);
    // 32 pieces in each of the 8 positions.
    expect(input.reduce((a, b) => a + b, 0)).toBe(32 * 8);
  });

  it('refuses a game with an illegal move', () => {
    expect(() => gamePositions(INITIAL_FEN, ['e2e5'])).toThrow('not legal');
  });
});

const RUY_LOPEZ = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1'.split(' ');

describe("Maia-3's network", () => {
  it('was built from the source of its fast routine', async () => {
    expect(await compileMultiply()).toBe(MULTIPLY_WASM);
    expect(canRunMaia()).toBe(true);
  });

  it('scores moves as ONNX Runtime does with the same made-up weights', () => {
    const network = new MaiaNetwork(madeUpWeights());
    const moves = [52 * 64 + 36, 0, 4095, 4096, 4351, 4200, 62 * 64 + 45, 12 * 64 + 28];
    const scores = network.run(maiaPlanes(gamePositions(INITIAL_FEN, RUY_LOPEZ)), 1100, 1900, moves);
    // From the exported network (data-prep/maia3-onnx-export.py) with these weights in place of its own.
    [1.5306, 1.5333, 1.5333, 59.9187, -39.0995, 59.9502, 1.5323, 1.5361].forEach((score, i) => expect(scores[i]).toBeCloseTo(score, 3));
    // Nothing is left over from one position to the next.
    network.run(maiaPlanes([INITIAL_FEN]), 800, 800, moves);
    expect(network.run(maiaPlanes(gamePositions(INITIAL_FEN, RUY_LOPEZ)), 1100, 1900, moves)).toEqual(scores);
  });

  it('gives every legal move a chance, the likeliest first', () => {
    const chances = maiaChances(new MaiaNetwork(madeUpWeights()), { startFen: INITIAL_FEN, moves: ['e2e4'], rating: 1500 });
    const values = [...chances.values()];
    expect(values).toHaveLength(20);
    expect(values.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    const even = maiaChances(new MaiaNetwork(evenWeights()), { startFen: INITIAL_FEN, moves: [], rating: 1500 });
    expect(new Set(even.values())).toEqual(new Set([1 / 20]));
  });

  it('says so when the weights are damaged, instead of playing by them', () => {
    const weights = new Map(evenWeights()).set('from', new Float32Array(256 * 256).fill(NaN));
    expect(() => maiaChances(new MaiaNetwork(weights), { startFen: INITIAL_FEN, moves: [], rating: 1500 })).toThrow('no usable answer');
  });
});

describe('the weights a phone keeps', () => {
  it('are a quarter of the size, each within half a step of 127 of the original', () => {
    const weights = madeUpWeights();
    const file = packWeights(weights);
    expect(file).toHaveLength(PACKED_BYTES);
    expect(PACKED_BYTES).toBeLessThan(5_300_000);
    const back = unpackWeights(file.buffer);
    for (const [name, rows] of SHAPES) {
      const step = rows > 1 ? 0.15 / 127 : 0;
      const off = weights.get(name)!.reduce((worst, x, i) => Math.max(worst, Math.abs(x - back.get(name)![i]!)), 0);
      expect(off, name).toBeLessThanOrEqual(step / 2 + 1e-6);
    }
  });

  it('are refused when the file is cut short or something else', () => {
    const file = packWeights(evenWeights());
    expect(() => unpackWeights(file.slice(0, -1).buffer)).toThrow('not a packed Maia-3 file');
    expect(() => unpackWeights(new ArrayBuffer(PACKED_BYTES))).toThrow('not a packed Maia-3 file');
  });
});
