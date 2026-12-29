import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, legalMoves, playUci } from '../src/chess.ts';
import type { EngineLine } from '../src/engine.ts';
import { forkIn, forkNear, towardsAFork, whatBecameOf, type QuickLine } from '../src/practise-forks.ts';

// White's knight goes to c7 with check and takes the rook.
const FORK = 'r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/4K3 w - - 0 1';
const FORKS: EngineLine = { depth: 10, pv: ['d5c7', 'e8d7', 'c7a8'], score: { cp: 700 } };
const other = (cp: number): EngineLine => ({ depth: 10, pv: [], score: { cp } });
/** Answers a position by the board alone; every other one is level, with its first legal move. */
const engine = (known: Record<string, EngineLine>): QuickLine => (fen) => Promise.resolve(known[fen.split(' ').slice(0, 2).join(' ')] ?? { depth: 10, pv: [legalMoves(fen)[0]!], score: { cp: 0 } });
const key = (fen: string) => fen.split(' ').slice(0, 2).join(' ');

describe('forkIn', () => {
  it('finds the fork the side to move can play', async () => {
    expect(await forkIn(FORK, engine({ [key(FORK)]: { ...FORKS, score: { cp: 400 } } }))).toEqual({ whose: 'yours', uci: 'd5c7' });
  });

  it('finds the fork the side to move has to stop, unless it costs them nothing', async () => {
    const black = FORK.replace(' w ', ' b ');
    expect(await forkIn(black, engine({ [key(FORK)]: { ...FORKS, score: { cp: 400 } } }))).toEqual({ whose: 'theirs', uci: 'd5c7' });
    const already = { ...other(-400), pv: ['e8d7'] };
    expect(await forkIn(black, engine({ [key(FORK)]: { ...FORKS, score: { cp: 400 } }, [key(black)]: already }))).toBeUndefined();
  });

  it('says nothing once the game is decided', async () => {
    expect(await forkIn(FORK, engine({ [key(FORK)]: { ...FORKS, score: { cp: 2000 } } }))).toBeUndefined();
  });
});

describe('towardsAFork', () => {
  // Black to move. King to e8 and rook to a8 each let the knight fork the two; the pawn move leaves nothing.
  const BEFORE = '3rk3/pp3ppp/8/3N4/8/8/PPP2PPP/4K3 b - - 0 1';
  const after = (uci: string) => key(playUci(BEFORE, uci)!.fenAfter);
  const turn = (chances: [string, number][], known: Record<string, EngineLine>) =>
    towardsAFork({ fen: BEFORE, ply: 0, chances: new Map(chances), chancesAfter: () => Promise.resolve(undefined), line: engine(known) });

  it('takes no move that walks into the fork, and none that hardly anybody would play', async () => {
    const forked: EngineLine = { ...FORKS, score: { cp: 400 } };
    expect(await turn([['h7h6', 0.9], ['d8a8', 0.1]], { [after('d8a8')]: forked })).toBeUndefined();
    expect(await turn([['h7h6', 0.96], ['g7g6', 0.04]], { [after('g7g6')]: { ...forked, pv: ['d5c7'] } })).toBeUndefined();
  });

  it('draws only from the moves after which a fork is there', async () => {
    const START = FORK.replace(' w ', ' b ');
    const line = engine({ [key(playUci(START, 'h7h6')!.fenAfter)]: { ...FORKS, score: { cp: 400 } } });
    const moves = await towardsAFork({ fen: START, ply: 0, chances: new Map([['e8d7', 0.6], ['h7h6', 0.3]]), chancesAfter: () => Promise.resolve(undefined), line });
    expect(moves).toEqual(new Map([['h7h6', 0.3]]));
  });

  it('leans towards a move with a fork one move further on, and leaves the others a chance', async () => {
    const fen = 'r3k3/pp3ppp/8/8/8/2N5/PPP2PPP/4K3 b - - 0 1';
    const chancesAfter = (moves: readonly string[]) => Promise.resolve(new Map(moves.length === 1 ? [[moves[0] === 'h7h6' ? 'c3d5' : 'h2h3', 1]] : [['g7g6', 1]]));
    const moves = await towardsAFork({ fen, ply: 10, chances: new Map([['a7a6', 0.5], ['h7h6', 0.5]]), chancesAfter, line: engine({}) });
    expect(moves!.get('h7h6')).toBeCloseTo(0.51);
    expect(moves!.get('a7a6')).toBeCloseTo(0.01);
  });
});

it('forkNear sees a safe fork by the board alone', () => {
  expect(forkNear(FORK)).toBe(true);
  expect(forkNear(INITIAL_FEN)).toBe(false);
});

it('what became of a fork goes by the move and its grade', () => {
  const yours = { whose: 'yours', uci: 'd5c7' } as const;
  const theirs = { ...yours, whose: 'theirs' } as const;
  expect(whatBecameOf(yours, 'd5c7', 'Best', undefined)).toBe('played');
  expect(whatBecameOf(yours, 'd5c7', 'Blunder', undefined)).toBeUndefined();
  expect(whatBecameOf(yours, 'd5e3', 'Mistake', undefined)).toBe('missed');
  expect(whatBecameOf(yours, 'd5e3', 'Good', undefined)).toBe('other');
  expect(whatBecameOf(theirs, 'a8d8', 'Good', undefined)).toBe('stopped');
  expect(whatBecameOf(theirs, 'a8d8', 'Blunder', 'd5c7')).toBe('allowed');
  // It stopped the fork and lost something else.
  expect(whatBecameOf(theirs, 'a8d8', 'Blunder', 'h5e8')).toBe('unrelated');
  expect(whatBecameOf(theirs, 'a8d8', 'Blunder', undefined)).toBeUndefined();
  expect(whatBecameOf(theirs, 'a8d8', undefined, undefined)).toBeUndefined();
});
