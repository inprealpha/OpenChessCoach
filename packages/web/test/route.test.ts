// The hash router's reading of a link: a screen, its parameters and a query.
import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/lib/route.ts';

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('reading a link into a route', () => {
  it('reads a screen and its parameters, with an empty query', () => {
    expect(parseRoute('#/review/12')).toEqual({ name: 'review', params: ['12'], query: {} });
    expect(parseRoute('#/lesson/italian-game')).toEqual({ name: 'lesson', params: ['italian-game'], query: {} });
    expect(parseRoute('')).toEqual({ name: '', params: [], query: {} });
  });

  it('reads the position a game plays on from, whichever way its spaces are written', () => {
    for (const spaces of ['%20', '+']) expect(parseRoute(`#/engine-game?fen=${FEN.replaceAll(' ', spaces)}`)).toEqual({ name: 'engine-game', params: [], query: { fen: FEN } });
  });

  it('reads a link with a lone %, as when it was cut off, instead of failing', () => {
    expect(parseRoute('#/lesson/italian%')).toEqual({ name: 'lesson', params: ['italian%'], query: {} });
  });

  it('opens the pairing link (#pair=CODE) at the root, with no query', () => {
    expect(parseRoute('#pair=6PMAU8F7S8CC')).toEqual({ name: '', params: [], query: {} });
  });
});
