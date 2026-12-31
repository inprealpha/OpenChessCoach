import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, test } from 'vitest';
import { positionOf, readingOf, sidesToMove, squareAt } from '../src/lib/picture/board-in-picture.ts';
import { tileNetwork } from '../src/lib/picture/tile-network.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const START_FROM_BLACK = 'RNBKQBNR/PPPPPPPP/8/8/8/8/pppppppp/rnbkqbnr';
const cut = new Blob();
const sure = (): number[] => Array<number>(64).fill(0.99);

describe('a board read from a picture', () => {
  test('is turned round when it was seen from Black’s side', () => {
    const { squares, bottom } = readingOf({ placement: START_FROM_BLACK, confidences: sure(), cut })!;
    expect(bottom).toBe('black');
    expect(positionOf(squares, bottom, 'white')).toBe(`${START} w KQkq - 0 1`);
    expect(sidesToMove({ squares }, bottom)).toEqual(['black', 'white']);
  });

  test('is seen from the side its numbers say, and otherwise leaves the side to the Player when the pawns can’t say', () => {
    const endgame = { placement: '8/PP4k1/8/8/8/8/5ppK/8', confidences: sure(), cut };
    expect(readingOf({ ...endgame, numbered: 'white' })).toMatchObject({ bottom: 'white', eitherSide: false });
    expect(readingOf({ ...endgame, numbered: 'black' })).toMatchObject({ bottom: 'black', eitherSide: false });
    expect(readingOf({ ...endgame, placement: '8/6k1/8/8/8/8/5q1K/8' })).toMatchObject({ eitherSide: true });
  });

  test('names the squares that were hard to read, from either side', () => {
    // The network counts from the bottom left of the picture, a FEN from the top left.
    const confidences = sure();
    confidences[1] = 0.5;
    const white = readingOf({ placement: START, confidences, cut })!;
    expect(white.unsure.map((place) => squareAt(place, white.bottom))).toEqual(['b1']);
    const black = readingOf({ placement: START_FROM_BLACK, confidences, cut })!;
    expect(black.unsure.map((place) => squareAt(place, black.bottom))).toEqual(['g8']);
  });

  test('is refused when too much of it is a guess, or no game can reach it', () => {
    expect(readingOf(null)).toBeUndefined();
    expect(readingOf({ placement: START, confidences: sure().fill(0.5, 0, 9), cut })).toBeUndefined();
    expect(readingOf({ placement: '8/8/8/8/8/8/8/8', confidences: sure(), cut })).toBeUndefined();
    expect(readingOf({ placement: '8/8/7P/8/8/8/8/8', confidences: sure().fill(0.5, 0, 3), cut })).toBeUndefined();
    expect(readingOf({ placement: '8/8/7K/8/8/8/8/8', confidences: sure().fill(0.5, 0, 3), cut })).toBeUndefined();
  });

  test('has only the side in check to move', () => {
    const { squares, bottom } = readingOf({ placement: '4k3/8/8/8/8/8/PPPPPPPP/4K2q', confidences: sure(), cut })!;
    expect(sidesToMove({ squares }, bottom)).toEqual(['white']);
  });
});

test('the network finds the model’s numbers in its file, and empty squares empty', () => {
  const file = readFileSync(createRequire(import.meta.url).resolve('@scoriiu/fenshot/model/chess-tiles-v2.onnx'));
  const chances = tileNetwork(new Uint8Array(file).buffer)(new Float32Array(64 * 1024).fill(0.8));
  for (let square = 0; square < 64; square++) expect(chances[square * 13]).toBeGreaterThan(0.9);
});
