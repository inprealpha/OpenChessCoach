import { describe, expect, it } from 'vitest';
import type { KnownMistake } from '../src/chance-answer.ts';
import { playUci } from '../src/chess.ts';
import type { Score } from '../src/engine.ts';
import { chooseToday, freshFor, hasAnswerToFind, PER_DAY, practiceDay, schedule, settle, takesWhatIsLeft, worth, type Try } from '../src/second-chance.ts';

/** Noon on a day of January 2026, on this computer's clock. */
const noon = (day: number) => new Date(2026, 0, 1 + day, 12).getTime();
const four = (day: number) => new Date(2026, 0, 1 + day, 4).getTime();
const t = (day: number, sound: boolean, first = true): Try => ({ at: noon(day), sound, first });

describe('when a second chance comes back', () => {
  it('is new until it is tried', () => {
    expect(schedule([])).toEqual({ done: false, due: null });
  });
  it('comes back the next day after a wrong first try, even when it was then found', () => {
    expect(schedule([t(0, false), t(0, true, false)])).toEqual({ done: false, due: four(1) });
  });
  it('comes back later each time it is found at once, and no more after three in a row', () => {
    expect(schedule([t(0, true)]).due).toBe(four(3));
    expect(schedule([t(0, true), t(3, true)]).due).toBe(four(13));
    expect(schedule([t(0, true), t(3, true), t(13, true)])).toEqual({ done: true, due: null });
  });
  it('waits until tomorrow with an answer the Player has just read, and keeps the count', () => {
    const seen = (day: number): Try => ({ at: noon(day), sound: false, first: false, shown: true });
    expect(schedule([seen(0)])).toEqual({ done: false, due: four(1) });
    expect(schedule([seen(0), t(1, true)])).toEqual({ done: false, due: four(4) });
    // Read on the day it came back: not today. Read while it was away anyway: no change.
    expect(schedule([t(0, true), seen(3)])).toEqual({ done: false, due: four(4) });
    expect(schedule([t(0, true), seen(1)])).toEqual({ done: false, due: four(3) });
  });
  it('counts a late evening as the same day', () => {
    const late = new Date(2026, 0, 2, 1, 30).getTime();
    expect(practiceDay(late)).toBe(four(0));
    expect(schedule([{ at: late, first: true, sound: false }]).due).toBe(four(1));
  });
  it('puts tries from two devices in order, and counts one first try a day', () => {
    // Found at noon on one device, but missed that morning on another whose try arrives later.
    const morning = { ...t(0, false), at: noon(0) - 3_600_000 };
    expect(settle([t(0, true), morning])).toEqual([morning, t(0, true, false)]);
    expect(schedule(settle([t(0, true), morning]))).toEqual({ done: false, due: four(1) });
    expect(settle([t(3, true), t(0, true)])).toEqual([t(0, true), t(3, true)]);
  });
  it('starts over after a miss', () => {
    expect(schedule([t(0, true), t(3, false)])).toMatchObject({ due: four(4) });
  });
  it('is asked on three days at most, found or not', () => {
    const missed = [t(0, false), t(0, true, false), t(1, true), t(4, false)];
    expect(schedule(missed)).toEqual({ done: true, due: null });
    // Going back to it later is not a first try.
    expect(schedule([...missed, t(9, true, false)])).toMatchObject({ done: true, due: null });
  });
});

it('prefers a smaller mistake the Player can learn from over a bigger one nobody finds', () => {
  expect(worth(0.3, 0.6)).toBeGreaterThan(worth(0.9, 0.12));
  expect(worth(0.4, null)).toBeCloseTo(0.2);
  expect(worth(0.4, 0.5, true)).toBeCloseTo(0.4);
});

describe('the new positions of a day', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 23, 12);
  const at = (game: number, ply: number, worth: number, held = false) => ({ position: `${game}/${ply}`, game, ply, gamesSince: 0, held, tries: [] as Try[], times: 1, worth, inReach: true });
  const names = (list: readonly { position: string }[]) => list.map((e) => e.position);
  const many = [at(1, 33, 0.9), at(1, 31, 0.8), at(1, 21, 0.7), at(2, 40, 0.6), at(3, 12, 0.5), at(4, 12, 0.4), at(5, 12, 0.3), at(6, 12, 0.2), at(7, 12, 0.1)];

  it('come from different games, the best of each first', () => {
    expect(names(chooseToday(many, now).fresh).slice(0, 7)).toEqual(['1/33', '2/40', '3/12', '4/12', '5/12', '6/12', '7/12']);
  });

  it('start with the costliest mistake of the newest game that has one', () => {
    const since = (list: typeof many, games: Record<number, number>) => list.map((e) => ({ ...e, gamesSince: games[e.game] ?? 9 }));
    // Game 8 is the newest, and the Player only held there. Nearly nobody finds the answer in game 9.
    const all = since([...many, at(6, 30, 0.05), at(8, 25, 0.9, true), { ...at(9, 20, 0.9), inReach: false }], { 9: 0, 8: 1, 6: 2 });
    for (let d = 0; d < 5; d++) expect(names(chooseToday(all, now + d * day).fresh)[0]).toBe('6/12');
    expect(names(chooseToday(all, now).fresh.filter((e) => !e.held)).slice(0, 5)).toEqual(['6/12', '1/33', '2/40', '3/12', '4/12']);
    // It comes before what came back, and once it was tried the next day starts with that game's other one.
    const back = { ...at(20, 12, 0.5), tries: [{ at: now - 2 * day, first: true, sound: false }] as Try[] };
    expect(chooseToday([...all, back], now).next!.position).toBe('6/12');
    const tried = all.map((e) => (e.position === '6/12' ? { ...e, tries: [{ at: now, first: true, sound: true }] } : e));
    expect(names(chooseToday(tried, now + day).fresh)[0]).toBe('6/30');
  });

  it('start, for somebody who never tried one, where the opponent takes something: the app can say why', () => {
    const all = [{ ...at(1, 20, 0.9), gamesSince: 0 }, { ...at(2, 20, 0.2), gamesSince: 1, punished: true }, { ...at(3, 20, 0.8), gamesSince: 2, punished: true }];
    expect(names(chooseToday(all, now).fresh)).toEqual(['2/20', '1/20', '3/20']);
    // The same all day, and by the newest game from the next day on.
    const tried = all.map((e) => (e.game === 2 ? { ...e, tries: [{ at: now, first: true, sound: true }] } : e));
    expect(names(chooseToday(tried, now).fresh)).toEqual(['1/20', '3/20']);
    const later = [...tried, { ...at(4, 20, 0.1), gamesSince: 0 }, { ...at(5, 20, 0.7), gamesSince: 1, punished: true }].map((e) => (e.game < 4 ? { ...e, gamesSince: e.gamesSince + 2 } : e));
    expect(names(chooseToday(later, now + day).fresh)[0]).toBe('4/20');
  });

  it('take a held position from another game where they can', () => {
    const { fresh } = chooseToday([...many, at(1, 25, 0.9, true), at(8, 25, 0.1, true)], now);
    expect(names(fresh.filter((e) => e.held))[0]).toBe('8/25');
  });

  it('ask about the earlier move first where one game must give more than one', () => {
    expect(names(chooseToday([at(1, 33, 0.9), at(1, 31, 0.8), at(2, 12, 0.7), at(1, 21, 0.1)], now).fresh)).toEqual(['1/21', '2/12', '1/31', '1/33']);
  });

  it('don’t change order as the day goes on', () => {
    let known = many;
    for (const position of names(chooseToday(many, now).fresh).slice(0, 5)) {
      expect(chooseToday(known, now).next!.position).toBe(position);
      known = known.map((e) => (e.position === position ? { ...e, tries: [{ at: now, first: true, sound: true }] } : e));
    }
    expect(chooseToday(known, now).next).toBeUndefined();
  });

  it('come back in the order they were tried', () => {
    const tried = [at(1, 33, 0.9), at(1, 31, 0.1)].map((e, i) => ({ ...e, tries: [{ at: now - i * 60_000, first: true, sound: false }] }));
    expect(chooseToday(tried, now + day).next!.position).toBe('1/31');
  });

  it('take turns with what came back, and start, five together in a day', () => {
    const back = Array.from({ length: 8 }, (_, i) => ({ ...at(20 + i, 12, 0.5), tries: [{ at: now - 2 * day + i * 60_000, first: true, sound: false }] as Try[] }));
    let known = [...many, ...back];
    const sitting = (count: number, from: number, more = false) => Array.from({ length: count }, (_, i) => {
      const { next } = chooseToday(known, from + i * 60_000, { more });
      known = known.map((e) => (e === next ? { ...e, tries: [...e.tries, { at: from + i * 60_000, first: true, sound: true }] } : e));
      return next?.position;
    });
    expect(sitting(4, now)).toEqual(['1/33', '20/12', '2/40', '21/12']);
    expect(chooseToday(known, now)).toMatchObject({ left: 1, due: 6 });
    // Later the same day there is one left; then it ends, however many have come back.
    expect(sitting(2, now + 3 * 3_600_000)).toEqual(['3/12', undefined]);
    expect(chooseToday(known, now + 4 * 3_600_000)).toMatchObject({ left: 0, due: 6 });
    // Whoever keeps going goes on in turns.
    expect(sitting(4, now + 5 * 3_600_000, true)).toEqual(['22/12', '4/12', '23/12', '5/12']);
  });

  it('are planned ahead as each day would choose them', () => {
    const kept = freshFor(many, now, 2);
    expect(names(kept)).toEqual(['1/33', '2/40', '3/12', '4/12', '5/12', '1/21', '6/12', '7/12', '1/31']);
    expect(names(kept.slice(0, 5))).toEqual(names(chooseToday(many, now).fresh.slice(0, 5)));
    expect(names(kept.slice(5))).toEqual(names(chooseToday(many.filter((e) => !kept.slice(0, 5).includes(e)), now + day).fresh.slice(0, 5)));
  });
});

describe('two positions of one game', () => {
  const now = Date.UTC(2026, 11, 23, 12);
  const before = '4k3/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1';
  /** Black passes with its king, so every move here can be played. */
  const at = (ply: number, best: string, game: string[], more: Partial<{ game: number; tries: Try[] }> = {}) => ({
    position: String(ply), game: 1, ply, gamesSince: 0, tries: [] as Try[], times: 1, worth: 1 / ply, inReach: true, ...more,
    mistake: () => ({ ply, uci: game[0], replies: game.slice(1), fenBefore: before, side: 'white', candidates: [{ uci: best, san: '', score: { cp: 0 }, pv: [best] }] }) as unknown as KnownMistake,
  });
  const next = (all: ReturnType<typeof at>[], days = 0, inOrder = false) => chooseToday(all, now + days * 86_400_000, { inOrder }).next?.position;
  const tried: Try[] = [{ at: now - 1000, first: true, sound: true }];

  it('are not asked on one day when the first shows the answer to the second', () => {
    const line = ['a2a3', 'e8d8', 'g1f3'];
    expect(next([at(21, 'e2e4', line, { tries: tried }), at(23, 'g1f3', ['h2h3'])])).toBeUndefined();
    expect(next([at(21, 'e2e4', line, { tries: tried }), at(23, 'g1f3', ['h2h3'])], 1)).toBe('23');
    // The best move is shown too, and it can be the same one. The opponent's moves are nobody's answer.
    expect(next([at(21, 'g1f3', ['a2a3'], { tries: tried }), at(23, 'g1f3', ['h2h3'])])).toBeUndefined();
    expect(next([at(21, 'e2e4', ['a2a3', 'e8d8'], { tries: tried }), at(23, 'g1f3', ['h2h3'])])).toBe('23');
    // So is what goes wrong for others, where the Player's own move held.
    const held = { ...at(21, 'e2e4', ['a2a3'], { tries: tried }), mistake: () => ({ ...at(21, 'e2e4', ['a2a3']).mistake(), held: { danger: 0.5, trap: { move: { uci: 'b2b4' }, replies: ['e8d8', 'g1f3'] } } }) as unknown as KnownMistake };
    expect(next([held, at(23, 'g1f3', ['h2h3'])])).toBeUndefined();
    // Another game's line is about other pieces.
    expect(next([at(21, 'e2e4', line, { tries: tried, game: 2 }), at(23, 'g1f3', ['h2h3'])])).toBe('23');
  });

  it('are both asked when the move comes too late in the line to be read, or the other is far off in the game', () => {
    const shuffle = ['h2h3', 'e8d8', 'h3h4', 'd8e8', 'h4h5', 'e8d8', 'h5h6', 'd8e8', 'a2a3', 'e8d8'];
    expect(next([at(21, 'e2e4', shuffle.toSpliced(8, 1, 'g1f3'), { tries: tried }), at(23, 'g1f3', ['h2h3'])])).toBeUndefined();
    expect(next([at(21, 'e2e4', [...shuffle, 'g1f3'], { tries: tried }), at(23, 'g1f3', ['h2h3'])])).toBe('23');
    expect(next([at(21, 'g1f3', ['a2a3'], { tries: tried }), at(31, 'g1f3', ['h2h3'])])).toBeUndefined();
    expect(next([at(21, 'g1f3', ['a2a3'], { tries: tried }), at(33, 'g1f3', ['h2h3'])])).toBe('33');
  });

  it('start with the one that was on the menu’s board, though another one shows it', () => {
    const all = [at(21, 'e2e4', ['a2a3', 'e8d8', 'g1f3']), at(23, 'g1f3', ['h2h3'])];
    expect(chooseToday(all, now, { inOrder: true, asked: '21' }).next?.position).toBe('21');
    // Each shows the other, so only one of them has a turn.
    const pair = [at(25, 'b2b3', ['c2c3']), at(27, 'b2b3', ['c2c4'])];
    expect(chooseToday(pair, now, { inOrder: true, asked: '27' }).next?.position).toBe('27');
  });

  it('are asked costliest first after a game, though the first shows the answer to the second', () => {
    const [costly, small] = [at(21, 'e2e4', ['a2a3', 'e8d8', 'g1f3']), at(23, 'g1f3', ['h2h3'])];
    expect(chooseToday([costly, small], now, { inOrder: true }).fresh).toEqual([costly]);
    expect(next([{ ...costly, tries: tried }, small], 1, true)).toBe('23');
  });

  it('are promised before a Review only when they will be asked, whether found or shown', () => {
    // 25 shows the answer to 27 and 27 to 25; 21 shows 23's; 29 stands alone.
    const all = [at(21, 'e2e4', ['a2a3', 'e8d8', 'g1f3']), at(23, 'g1f3', ['h2h3']), at(25, 'b2b3', ['c2c3']), at(27, 'b2b3', ['c2c4']), at(29, 'd2d4', ['h2h4'])];
    for (const how of [{ sound: true }, { sound: false, shown: true }]) {
      let left = all;
      const today = () => chooseToday(left, now, { inOrder: true });
      const promised = today().fresh.map((e) => e.position);
      expect(promised).toEqual(['21', '25', '29']);
      const asked: string[] = [];
      for (let e = today().next; e; e = today().next) {
        // What is still to come is right at every step too.
        expect(today().fresh.map((e) => e.position)).toEqual(promised.slice(asked.length));
        asked.push(e.position);
        left = left.map((x) => (x === e ? { ...x, tries: [{ at: now, first: true, ...how }] } : x));
      }
      expect(asked).toEqual(promised);
    }
  });

  it('keep a move whose squares another piece uses later', () => {
    // The king stands on d1 by then, and goes to e1. The queen going there would have been the answer.
    const queen = { ...at(23, 'd1e1', ['h2h3']), mistake: () => ({ ...at(23, 'd1e1', ['h2h3']).mistake(), fenBefore: '4k3/8/8/8/8/8/8/3Q3K w - - 0 1' }) };
    const line = (fenBefore: string) => ({ ...at(21, 'e2e4', ['d1e1'], { tries: tried }), mistake: () => ({ ...at(21, 'd1c1', ['d1e1']).mistake(), fenBefore }) });
    expect(next([line('4k3/8/8/8/8/8/8/3K4 w - - 0 1'), queen])).toBe('23');
    expect(next([line('4k3/8/8/8/8/8/8/3Q3K w - - 0 1'), queen])).toBeUndefined();
  });
});

describe('positions the Player held', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 23, 12);
  const at = (position: string, held: boolean, tries: Try[] = []) => ({ position, game: Number(position.split(' ')[1]) + (held ? 100 : 0), ply: 20, gamesSince: 0, held, tries, times: held ? 0 : 1, worth: 0.2, inReach: true });
  const known = [...Array.from({ length: 6 }, (_, i) => at(`wrong ${i}`, false)), ...Array.from({ length: 6 }, (_, i) => at(`held ${i}`, true))];

  it('come up at most once a day, never first, and in every other place equally often', () => {
    const days = Array.from({ length: 25 }, (_, d) => chooseToday(known, now + d * day).fresh.slice(0, PER_DAY).map((e) => !!e.held));
    for (const share of days) expect(share.filter(Boolean).length).toBeLessThanOrEqual(1);
    // On five days of 25 none does, so four mistakes in a row don't say what the fifth is.
    expect([0, 1, 2, 3, 4].map((place) => days.filter((share) => share[place]).length)).toEqual([0, 5, 5, 5, 5]);
  });

  it('keep the same order as the day goes on', () => {
    const order = chooseToday(known, now).fresh.map((e) => e.position);
    const tried = known.map((e) => (e.position === order[0] ? { ...e, tries: [{ at: now, first: true, sound: true }] } : e));
    expect(chooseToday(tried, now + 1000).fresh.map((e) => e.position)).toEqual(order.slice(1));
  });

  it('are at most one when no mistake is left to hide among', () => {
    for (const d of [0, 1, 2]) expect(chooseToday(known.filter((e) => e.held), now + d * day).fresh.length).toBeLessThanOrEqual(1);
  });

  it('never come back once held again, and come back like a mistake once missed', () => {
    const held: Try = { at: now, first: true, sound: true };
    expect(schedule([held], true)).toMatchObject({ done: true, due: null });
    expect(schedule([{ ...held, sound: false }], true)).toMatchObject({ done: false });
    expect(schedule([{ ...held, sound: false }, { ...held, at: now + day }], true)).toMatchObject({ done: false });
  });
});

describe('other people’s positions', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 23, 12);
  const at = (position: string, tries: Try[] = [], level?: number) => ({ position, game: Number(position.split(' ')[1]), ply: 20, gamesSince: 0, tries, times: 1, worth: 0.2, inReach: true, ...(level ? { level } : {}) });
  const back = Array.from({ length: 20 }, (_, i) => at(`back ${i}`, [{ at: now - 2 * day + i * 60_000, first: true, sound: false }]));
  const others = Array.from({ length: 30 }, (_, i) => at(`other ${i}`, [], 1200));
  /** One sitting: which kinds come up, until nothing does. */
  const sitting = (from: ReturnType<typeof at>[], options: Parameters<typeof chooseToday>[2] = {}, most = 12) => {
    let known = from;
    const kinds: string[] = [];
    while (kinds.length < most) {
      const { next } = chooseToday(known, now + kinds.length * 60_000, options);
      if (!next) break;
      known = known.map((e) => (e === next ? { ...e, tries: [...e.tries, { at: now + kinds.length * 60_000, first: true, sound: true }] } : e));
      kinds.push(next.position.split(' ')[0]!);
    }
    return { kinds: kinds.join(' '), known };
  };

  it('take turns with those that came back', () => {
    expect(sitting(others, { more: true }).kinds).toBe(Array(12).fill('other').join(' '));
    const missed = back.map((e) => ({ ...e, level: 1200 }));
    expect(sitting([...missed, ...others], { more: true }).kinds).toBe('other back other back other back other back other back other back');
  });

  it('come back when they went wrong, three times at most, and are over once found at once', () => {
    const wrong = (days: number): Try => ({ at: now + days * day, first: true, sound: false, shown: true });
    const right = (days: number): Try => ({ at: now + days * day, first: true, sound: true });
    const next = (tries: Try[], days: number) => chooseToday([at('other 40', tries, 1200)], now + days * day).next?.position;
    expect(next([wrong(0)], 0)).toBeUndefined();
    expect(next([wrong(0)], 1)).toBe('other 40');
    expect(next([right(0)], 30)).toBeUndefined();
    expect(next([wrong(0), right(1)], 2)).toBeUndefined();
    expect(next([wrong(0), right(1)], 4)).toBe('other 40');
    expect(next([wrong(0), wrong(1), wrong(2)], 30)).toBeUndefined();
    expect(chooseToday([at('other 40', [wrong(0)], 1200)], now)).toMatchObject({ next: undefined, backIn: 1 });
  });
});

it('asks what the Player missed in a Lesson as one that came back, and is done with it when found at once', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 23, 12);
  const missed = (tries: Try[], n = 0) => ({ position: `lesson ${n}`, game: -1 - n, ply: 3, gamesSince: 0, tries, times: 0, worth: 0, inReach: true, lesson: 'forks' });
  const seen = (days: number): Try => ({ at: now - days * day, first: false, sound: false, shown: true });
  const only = (tries: Try[], days = 0) => chooseToday([missed(tries)], now + days * day);
  // None of the day's five new ones is spent on it.
  expect(only([])).toMatchObject({ due: 1, fresh: [], newToday: 0, next: { position: 'lesson 0' } });
  expect(only([{ at: now - 60_000, first: true, sound: true }])).toMatchObject({ next: undefined, newToday: 0, today: { tried: 1, again: { tried: 1 } } });
  expect(only([seen(0)])).toMatchObject({ next: undefined, backIn: 1, due: 0 });
  expect(only([seen(1), { at: now, first: true, sound: true }], 30)).toMatchObject({ next: undefined, backIn: null });
  expect(only([seen(1), { at: now, first: true, sound: false }], 1).next).toBeDefined();
  expect(only([seen(1)]).today.again.tried).toBe(0);
});

describe('an answer to find', () => {
  // White takes on d5, or goes for the queen that takes back.
  const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const TAKES = ['e4d5'];
  const line = (pv: string[], ...cps: number[]) => hasAnswerToFind(fen, cps.map((cp) => ({ pv, score: { cp } })));
  const replies = (...cps: number[]) => line(TAKES, ...cps);
  it('is one that is better than another', () => {
    expect(replies(300, 40, 20, 10, 0)).toBe(true);
    // A piece to take, though the chances hardly move with everything won already.
    expect(replies(1400, 900, 880, 870, 860)).toBe(true);
  });
  it('is none where any calm move will do: a chance was missed, and nothing refutes the move', () => {
    expect(replies(310, 305, 290, 288, 285)).toBe(false);
    expect(replies()).toBe(false);
  });
  it('is none where the opponent has one legal move', () => {
    expect(replies(900)).toBe(false);
  });
  it('is none where the best one is quiet, unless it takes something or gives check with the move after', () => {
    expect(line(['b1c3', 'd5e4', 'g1h3'], 300, 40)).toBe(false);
    expect(line(['b1c3', 'g8f6', 'e4d5'], 300, 40)).toBe(true);
  });
});

describe('what a move left', () => {
  const takes = (fenBefore: string, uci: string, reply: string, playedScore: Score = { cp: -300 }) =>
    takesWhatIsLeft({ fenBefore, uci, fenAfter: playUci(fenBefore, uci)!.fenAfter, playedScore }, reply);
  it('is what the answer takes and comes out ahead, also when the move had taken less', () => {
    // 1. e4 e5 2. Qh5 Nc6 3. Qxf7+, a queen for a pawn.
    expect(takes('r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3', 'h5f7', 'e8f7')).toBe(true);
  });
  it('is no even trade', () => {
    // The queens face each other, both defended.
    expect(takes('rnbqkbnr/ppp2ppp/8/8/8/3Q4/PPP2PPP/RNB1KBNR b KQkq - 0 4', 'd8d6', 'd3d6')).toBe(false);
    // Bxf3 takes a bishop, and the queen takes back.
    expect(takes('r2qk2r/p1p1np1p/1p1p1bp1/1N6/2P1b3/5B2/P2B1PPP/1R1Q1RK1 b kq - 1 14', 'e4f3', 'd1f3')).toBe(false);
  });
  it('is not what the answer takes on its way to mate', () => {
    // Qxf2 is mate.
    expect(takes('rnb1k1nr/pp1p1p1p/2p2qp1/2b2N2/4P3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 7', 'f5g3', 'f6f2', { mate: -1 })).toBe(false);
  });
});
