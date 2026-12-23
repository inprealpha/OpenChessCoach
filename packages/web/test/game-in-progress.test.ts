// The main menu offers Continue your game only for an Engine Game this device can carry on with.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { continuable } from '../src/lib/game-in-progress.ts';

const saved = (over: Record<string, unknown>) => ({ clientId: 'x', playerSide: 'white', strength: 2, moves: [], grades: [], live: false, startedAt: '2026-10-25T00:00:00Z', ...over });
/** Just after the games above were last played. */
const played = Date.parse('2026-10-25T00:01:00Z');
const scholarsMate = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];

describe('a saved Engine Game to continue', () => {
  it('gives the side and the move number the game is at, as the move list counts them', () => {
    expect(continuable(saved({ moves: [] }), played)).toEqual({ fen: INITIAL_FEN, playerSide: 'white', moveNumber: 1, old: false });
    expect(continuable(saved({ playerSide: 'black', moves: ['e2e4'] }), played)).toEqual({ fen: playLine(INITIAL_FEN, ['e2e4'])[0]?.fenAfter, playerSide: 'black', moveNumber: 1, old: false });
    expect(continuable(saved({ moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'] }), played)).toEqual({ fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', playerSide: 'white', moveNumber: 3, old: false });
  });

  it('continues a game played on from another position there', () => {
    const from = { startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5'] };
    expect(continuable(saved({ from, moves: ['b8c6'] }), played)).toEqual({ fen: 'r1b1kbnr/pppp1ppp/2n5/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 1 4', playerSide: 'white', moveNumber: 4, old: false });
    expect(continuable(saved({ from: { startFen: INITIAL_FEN, moves: ['e2e5'] }, moves: [] }))).toBeNull();
  });

  it('is old once it has not been played for half a day', () => {
    const at = (time: string, over = {}) => continuable(saved({ playedAt: '2026-10-25T20:00:00Z', ...over }), Date.parse(time))!.old;
    expect(at('2026-10-26T07:00:00Z')).toBe(false);
    expect(at('2026-10-26T09:00:00Z')).toBe(true);
    // Kept before the app noted when a game was last played.
    expect(at('2026-10-25T13:00:00Z', { playedAt: undefined })).toBe(true);
  });

  it.each([
    ['a game with its result', saved({ moves: scholarsMate, result: '1-0', termination: 'checkmate' })],
    // The app closed after the last move was saved but before the result was.
    ['a checkmate on the board with no result yet', saved({ moves: scholarsMate })],
    ['the Player checkmated, no result yet', saved({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] })],
    ['a side that is not White or Black', saved({ playerSide: 'red', moves: ['e2e4'] })],
    ['a move that cannot be played', saved({ moves: ['e2e5', 'e7e5'] })],
    ['moves that are not a list of moves', saved({ moves: 'e2e4' })],
    ['a move that is not text', saved({ moves: ['e2e4', 7] })],
    ['something that is not a game', 'garbage'],
    ['nothing', undefined],
  ])('is not offered for %s', (_name, value) => {
    expect(continuable(value)).toBeNull();
  });
});
