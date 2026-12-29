import { describe, expect, it } from 'vitest';
import { clockComment, clockSays, clockText, gameTimes, hurry, leavingSays, ranOut, timeSays, type ClockRecord } from '../src/move-times.ts';

const pgn = (control: string, moves: string, more = '') => `[TimeControl "${control}"]\n${more}\n${moves} *`;
const at = (clock: string) => `{[%clk ${clock}]}`;

describe('the times in a PGN', () => {
  it('takes the increment off, and leaves each side’s first move out', () => {
    const times = gameTimes(pgn('600+5', `1. e4 ${at('0:10:05')} e5 ${at('0:09:50')} 2. Nf3 ${at('0:10:07')} Nc6 ${at('0:09:00.5')} 3. Bc4 ${at('0:12:00')}`))!;
    expect(times.base).toBe(600);
    expect(times.moves).toEqual([undefined, undefined, { left: 605, spent: 3 }, { left: 590, spent: 54.5 }, { left: 607, spent: 0 }]);
    expect(times.end).toEqual({ white: 720, black: 540.5 });
  });
  it('knows whose clock it is when Black moves first, and reads no time from a variation', () => {
    const times = gameTimes(pgn('60', `1... e5 ${at('0:00:50')} (1... d5 ${at('0:00:01')}) 2. Nf3 ${at('0:00:40')}`, '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]\n'))!;
    expect(times.end).toEqual({ black: 50, white: 40 });
  });
  it.each([
    ['played over days', pgn('1/86400', `1. e4 ${at('23:00:00')}`)],
    ['without times', pgn('600', '1. e4 e5')],
    ['without a time control', `1. e4 ${at('0:10:00')} *`],
  ])('has none for a game %s', (_, text) => {
    expect(gameTimes(text)).toBeUndefined();
  });
  it('writes a clock as it reads one', () => {
    expect(gameTimes(pgn('60', `1. e4 ${clockComment(58.9)}`))!.end.white).toBe(58.9);
  });
});

it.each([
  [{ spent: 3.9, left: 480 }, 'You played Bg5 in 3 seconds, with 8 minutes left.'],
  [{ spent: 0, left: 300 }, 'You played Bg5 in 1 second, with 5 minutes left.'],
  [{ spent: 4, left: 480 }, undefined],
  [{ spent: 1, left: 299 }, undefined],
  [{ spent: 1, left: 14 }, 'You had 14 seconds left.'],
  [undefined, undefined],
])('beside a mistake, %o says %s', (time, says) => {
  expect(timeSays({ base: 600, increment: 0, moves: [time], end: {} }, { ply: 1, san: 'Bg5' })).toBe(says);
});

it('says nothing of seconds left in bullet until there are hardly any', () => {
  const says = (left: number) => timeSays({ base: 60, increment: 0, moves: [{ spent: 1, left }], end: {} }, { ply: 1, san: 'Bg5' });
  expect([says(14), says(6)]).toEqual([undefined, 'You had 6 seconds left.']);
});

it('writes a clock as a clock', () => {
  expect([5, 492.9, 3725].map(clockText)).toEqual(['0:05', '8:12', '1:02:05']);
});

it('tells a loss on time from other endings', () => {
  expect(['Time forfeit', 'Sam won on time', 'Sam won by resignation', 'Normal', 'Abandoned', undefined].map((how) => ranOut(how))).toEqual([true, true, false, false, false, false]);
});

it('takes somebody whose clock ran down from plenty for having left the game', () => {
  const lost = (white: number, base = 600, increment = 0) => ranOut('Time forfeit', { base, increment, moves: [], end: { white, black: 5 } }, 'white');
  expect([lost(8), lost(120), lost(121), lost(500)]).toEqual([true, true, false, false]);
  // With extra seconds a move, more is left when it gets tight.
  expect([lost(50, 180, 2), lost(100, 180, 2)]).toEqual([true, false]);
  expect(ranOut('Time forfeit', { base: 600, increment: 0, moves: [], end: { black: 5 } }, 'white')).toBe(true);
});

describe('over many games', () => {
  const kind = (rest: Partial<ClockRecord>): ClockRecord => ({ name: 'Lichess blitz', looked: 40, lost: 12, onTime: 0, winning: 0, ...rest });
  const says = (...kinds: ClockRecord[]) => clockSays({ kinds, moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } });
  it('counts losses on time, none of them too, beside what is typical', () => {
    expect(says(kind({}))).toEqual(['Lichess blitz: none of your last 12 losses were on time (other players: about 1 in 5).']);
    expect(says(kind({ onTime: 5, winning: 2 }))).toEqual([
      'Lichess blitz: 5 of your last 12 losses were on time (other players: about 1 in 5). You were winning in 2 of them.',
    ]);
    expect(says(kind({ name: 'Lichess classical', lost: 1, onTime: 1, winning: 1 }))).toEqual(['Lichess classical: your only loss was on time. You were winning then.']);
    expect(says(kind({ lost: 1 }))).toEqual(['Lichess blitz: your only loss wasn’t on time (other players: about 1 in 5).']);
    // Until the Engine has looked through them all, nobody knows in how many they were winning.
    expect(says(kind({ onTime: 5, winning: undefined }))).toEqual(['Lichess blitz: 5 of your last 12 losses were on time (other players: about 1 in 5).']);
    expect(says(kind({ lost: 0 }))).toEqual([]);
  });
  it('says how many mistakes were quick only once there are thirty', () => {
    expect(clockSays({ kinds: [], moves: { of: 90, quick: 30 }, mistakes: { of: 29, quick: 29 } })).toEqual([]);
    expect(clockSays({ kinds: [], moves: { of: 90, quick: 30 }, mistakes: { of: 30, quick: 6 } })).toEqual(['With 5 minutes or more left, you played 33% of your moves within 3 seconds (other players: about 35%), and 20% of your mistakes (about 20%).']);
  });
  it('says whether pieces are left on quick moves or with the time running out, beside all their moves', () => {
    const [all, left] = [{ of: 0, quick: 0, short: 0 }, { of: 0, quick: 0, short: 0 }];
    // Of a five-minute game: at once, after a think, and with 20 seconds left.
    const times = [{ spent: 3.9, left: 200 }, { spent: 12, left: 180 }, { spent: 4, left: 20 }];
    for (let i = 0; i < 90; i++) hurry(all, times[i % 3]!, 300);
    for (let i = 0; i < 30; i++) hurry(left, times[i % 2]!, 300);
    const clock = { kinds: [], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } };
    expect(leavingSays({ ...clock, leaving: { all, left } })).toBe('Of the 30 moves that left something to be taken, 50% were played within 3 seconds and 0% with less than a tenth of the time left. Of all their moves, 33% and 33%.');
    expect(leavingSays({ ...clock, leaving: { all, left: { ...left, of: 29 } } })).toBeUndefined();
  });
});
