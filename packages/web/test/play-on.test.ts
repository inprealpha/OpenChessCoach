// Playing on from a solved second chance: when it is offered, and a link that carries the game.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { playOnFrom, playOnLink, playerFirst, stillOpen, worthPlayingOn } from '../src/lib/play-on.ts';

const queryOf = (link: string) => Object.fromEntries(new URLSearchParams(link.split('?')[1]));
const ENDING = '8/8/8/4k3/8/8/4P3/4K2R b K - 0 40';

describe('playing on from a position of the Player’s own game', () => {
  it.each([
    [{ cp: 300 }, true],
    [{ cp: 299 }, false],
    [{ cp: -600 }, false],
    [{ mate: 6 }, true],
    // Nothing left to play: the line on the screen already shows this mate.
    [{ mate: 3 }, false],
    [{ mate: -5 }, false],
  ])('is offered with a score of %j: %s', (score, offered) => {
    expect(worthPlayingOn(score)).toBe(offered);
  });

  it.each([
    [{ cp: 250 }, true],
    [{ cp: 0 }, true],
    [{ cp: -40 }, true],
    [{ cp: -100 }, false],
    [{ mate: 2 }, false],
    [{ mate: -5 }, false],
  ])('is offered where the game went wrong with a score of %j: %s', (score, offered) => {
    expect(stillOpen(score)).toBe(offered);
  });

  it('gets from its link the position, the moves before it and the Player’s side', () => {
    const before = { startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5'] };
    const link = playOnLink(before, 'white');
    expect(link).not.toContain('fen=');
    const from = playOnFrom(queryOf(link))!;
    expect(from).toEqual({ ...before, side: 'white', fen: 'rnb1kbnr/pppp1ppp/8/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 3' });
    expect(playerFirst(from)).toBe(false);
    // Where they resigned they may not be winning, and the form mustn't say so.
    expect(playOnFrom(queryOf(playOnLink(before, 'white', 'resigned')))).toEqual({ ...from, because: 'resigned' });
    expect(playOnFrom(queryOf(playOnLink(before, 'white', 'mistake')))).toEqual({ ...from, because: 'mistake' });
    // The game it comes from, to go back to; other people's games have none.
    expect(playOnFrom(queryOf(playOnLink({ ...before, id: 7 }, 'white')))).toEqual({ ...from, id: 7 });
    expect(playOnFrom({ ...queryOf(link), game: '-7' })).toEqual(from);
  });

  it('keeps the start of a game that began from another position', () => {
    const before = { startFen: ENDING, moves: ['e5e4'] };
    expect(playOnFrom(queryOf(playOnLink(before, 'white')))).toEqual({ ...before, side: 'white', fen: '8/8/8/8/4k3/8/4P3/4K2R w K - 1 41' });
  });

  it('starts at a position nothing led to, such as one set up on the Board, and never at the first of all', () => {
    expect(playOnFrom(queryOf(playOnLink({ startFen: ENDING, moves: [] }, 'black')))).toEqual({ startFen: ENDING, moves: [], side: 'black', fen: ENDING });
    expect(playOnFrom(queryOf(playOnLink({ startFen: INITIAL_FEN, moves: [] }, 'white')))).toBeUndefined();
  });

  it.each([
    ['no moves', { side: 'white' }],
    ['no side', { moves: 'e2e4' }],
    ['a side that is not one', { side: 'red', moves: 'e2e4' }],
    ['a move that cannot be played', { side: 'white', moves: 'e2e4 e2e4' }],
    ['a start that is not a position', { side: 'white', moves: 'e2e4', fen: 'nonsense' }],
    ['a game that is over there', { side: 'black', moves: 'f2f3 e7e5 g2g4 d8h4' }],
  ])('is the plain Engine Game for a link with %s', (_, query) => {
    expect(playOnFrom(query)).toBeUndefined();
  });
});
