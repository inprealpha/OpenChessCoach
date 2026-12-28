import { describe, expect, it } from 'vitest';
import type { KnownMistake } from '../src/chance-answer.ts';
import { chooseToday, freshFor, hasAnswerToFind, hasChoice, mistakeRate, NEW_PER_DAY, practiceDay, schedule, settle, worth, type GameCount, type Try } from '../src/second-chance.ts';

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

describe('the mistake rate', () => {
  /** Games of 30 decisions with these mistakes, repeated to fill twenty. */
  const twenty = (...mistakes: number[]): GameCount[] => Array.from({ length: 20 }, (_, i) => ({ decisions: 30, mistakes: mistakes[i % mistakes.length]! }));
  it('says nothing from a handful of games', () => {
    expect(mistakeRate(twenty(3).slice(0, 4))).toBeNull();
    expect(mistakeRate(twenty(3).slice(0, 5))).toEqual({ games: 5, per40: 4 });
  });
  it('counts the newest forty games', () => {
    expect(mistakeRate([...twenty(3), ...twenty(0), ...twenty(9)])).toEqual({ games: 40, per40: 2 });
  });
  it('survives games with nothing to decide', () => {
    expect(mistakeRate(Array.from({ length: 10 }, () => ({ decisions: 0, mistakes: 0 })))).toBeNull();
  });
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

  it('take turns with what came back, and start', () => {
    const back = Array.from({ length: 8 }, (_, i) => ({ ...at(20 + i, 12, 0.5), tries: [{ at: now - 2 * day + i * 60_000, first: true, sound: false }] as Try[] }));
    let known = [...many, ...back];
    const sitting = (count: number, from: number) => Array.from({ length: count }, (_, i) => {
      const { next } = chooseToday(known, from + i * 60_000);
      known = known.map((e) => (e === next ? { ...e, tries: [...e.tries, { at: from + i * 60_000, first: true, sound: true }] } : e));
      return next?.position;
    });
    expect(sitting(4, now)).toEqual(['1/33', '20/12', '2/40', '21/12']);
    // Later the same day it goes on from there; with the day's five new ones done, the rest came back.
    expect(sitting(10, now + 3 * 3_600_000)).toEqual(['3/12', '22/12', '4/12', '23/12', '5/12', '24/12', '25/12', '26/12', '27/12', undefined]);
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
    const days = Array.from({ length: 25 }, (_, d) => chooseToday(known, now + d * day).fresh.slice(0, NEW_PER_DAY).map((e) => !!e.held));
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
  const fresh = Array.from({ length: 20 }, (_, i) => at(`new ${i}`));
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

  it('wait until none of the Player’s own is left, where new ones and those that came back take turns', () => {
    expect(sitting([...fresh, ...back, ...others]).kinds).toBe('new back new back new back new back new back back back');
  });

  it('fill the ten minutes when little or nothing of the Player’s own waits', () => {
    expect(sitting([...fresh.slice(0, 2), ...others]).kinds).toBe('new new other other other other other other');
    expect(sitting(others).kinds).toBe(Array(8).fill('other').join(' '));
    expect(sitting(others, { more: true }).kinds).toBe(Array(12).fill('other').join(' '));
  });

  it('are counted for the menu: as many as get a turn in the ten minutes', () => {
    const left = (all: ReturnType<typeof at>[]) => chooseToday(all, now, { own: true }).others;
    expect(left(others)).toBe(8);
    expect(left([...fresh.slice(0, 2), ...others])).toBe(6);
    expect(left([...fresh, ...back, ...others])).toBe(0);
    // Five new ones: other people's fill the eight up.
    expect(sitting([...fresh, ...others]).kinds.split(' ').filter((k) => k === 'other')).toHaveLength(3);
    expect(left([...fresh, ...others])).toBe(3);
    expect(left(others.slice(0, 3))).toBe(3);
    // One left after a wrong move is still to be put right.
    expect(left([at('other 40', [{ at: now - 60_000, first: true, sound: false }], 1200), ...others])).toBe(8);
    expect(left(sitting(others, {}, 8).known)).toBe(0);
  });

  it('are asked once, and change no count but what today came to', () => {
    const { known } = sitting(others);
    const later = chooseToday(known, now + day);
    expect(later.next!.tries).toEqual([]);
    expect(later).toMatchObject({ due: 0, newToday: 0, backIn: null });
    expect(chooseToday(known, now + 3_600_000)).toMatchObject({ next: undefined, newToday: 0, today: { tried: 8, found: 8 } });
  });

  it('come back, before new ones, when three moves to judge were judged wrong, and three times at most', () => {
    const three = (tries: Try[]) => ({ ...at('other 40', tries, 1200), three: [] });
    const wrong = (days: number): Try => ({ at: now + days * day, first: true, sound: false, shown: true });
    const right = (days: number): Try => ({ at: now + days * day, first: true, sound: true });
    const next = (tries: Try[], days: number) => chooseToday([...others, three(tries)], now + days * day).next!.position;
    expect(next([wrong(0)], 0)).toBe('other 0');
    expect(next([wrong(0)], 1)).toBe('other 40');
    expect(next([right(0)], 30)).toBe('other 0');
    expect(next([wrong(0), right(1)], 2)).toBe('other 0');
    expect(next([wrong(0), right(1)], 4)).toBe('other 40');
    expect(next([wrong(0), wrong(1), wrong(2)], 30)).toBe('other 0');
    expect(chooseToday([three([wrong(0)])], now)).toMatchObject({ next: undefined, others: 0, backIn: 1 });
    expect(chooseToday([three([wrong(0)])], now + day, { own: true })).toMatchObject({ next: undefined, due: 0, others: 1, backIn: null });
  });

  it('are half new ones at least while any are left, and what the day had no room for comes tomorrow', () => {
    const three = (n: number) => ({ ...at(`missed ${n}`, [{ at: now - day - n * 60_000, first: true, sound: false, shown: true }], 1200), three: [] });
    const missed = Array.from({ length: 8 }, (_, n) => three(n));
    const seen = sitting([...missed, ...others]);
    const asked = seen.known.filter((e) => e.tries.some((t) => t.first && t.at >= practiceDay(now)));
    expect(asked.filter((e) => e.position.startsWith('missed')).map((e) => e.position)).toEqual(['missed 4', 'missed 5', 'missed 6', 'missed 7']);
    expect(asked).toHaveLength(8);
    expect(chooseToday(seen.known, now + 3_600_000)).toMatchObject({ next: undefined, backIn: 1, today: { tried: 8, found: 8, again: { tried: 4, found: 4 } } });
    // With nothing new left, all of them come.
    expect(chooseToday(sitting(missed).known, now + 3_600_000).today).toMatchObject({ tried: 8, again: { tried: 8 } });
  });

  it('give up places to what the Player missed in a Lesson, which takes none of the Player’s own and is over when found at once', () => {
    const seen = (n: number, days = 1): Try => ({ at: now - days * day + n * 60_000, first: false, sound: false, shown: true });
    const missed = Array.from({ length: 8 }, (_, n) => ({ ...at(`lesson ${n}`, [seen(n)]), lesson: 'forks' }));
    const own = [...fresh, ...back];
    expect(sitting([...own, ...missed, ...others]).kinds).toBe(sitting(own).kinds);
    expect(sitting([...missed, ...others]).kinds.split(' ').filter((k) => k === 'lesson')).toHaveLength(4);
    const only = (tries: Try[], days = 0) => chooseToday([{ ...at('lesson 0', tries), lesson: 'forks' }], now + days * day);
    expect(only([seen(0, 0)])).toMatchObject({ next: undefined, backIn: 1, due: 0 });
    expect(only([seen(0), { at: now, first: true, sound: true }], 30)).toMatchObject({ next: undefined, backIn: null });
    expect(only([seen(0), { at: now, first: true, sound: false }], 1).next).toBeDefined();
    expect(only([seen(0)]).today.again.tried).toBe(0);
  });

  it('are left out where only the Player’s own are asked for, even one left after a wrong move', () => {
    const left = at('other 40', [{ at: now - 60_000, first: true, sound: false }], 1200);
    expect(chooseToday([left, ...others], now).next).toBe(left);
    expect(chooseToday([left, ...others], now, { own: true })).toMatchObject({ next: undefined, today: { tried: 1 } });
    expect(chooseToday([left, ...fresh], now, { own: true }).next!.position).toMatch(/^new/);
  });
});

describe('an answer to find', () => {
  const replies = (...cps: number[]) => cps.map((cp) => ({ uci: 'a1a2', san: 'Ra2', pv: ['a1a2'], score: { cp } }));
  it('is one that is better than another', () => {
    expect(hasAnswerToFind(replies(300, 40, 20, 10, 0))).toBe(true);
    // A piece to take, though the chances hardly move with everything won already.
    expect(hasAnswerToFind(replies(1400, 900, 880, 870, 860))).toBe(true);
  });
  it('is none where any calm move will do: a chance was missed, and nothing refutes the move', () => {
    expect(hasAnswerToFind(replies(310, 305, 290, 288, 285))).toBe(false);
    expect(hasAnswerToFind([])).toBe(false);
  });
});

it('leaves nothing to choose where the opponent has a king alone, or one legal move', () => {
  expect(hasChoice('6Q1/8/8/2K5/8/2k5/8/8 b - - 0 90')).toBe(false);
  expect(hasChoice('6Q1/8/8/2K5/8/2k5/7p/8 b - - 0 90')).toBe(true);
  expect(hasChoice('6Q1/8/8/2K5/8/2k5/7P/8 b - - 0 90')).toBe(false);
  expect(hasChoice('k7/8/1Q6/8/8/8/p7/K7 b - - 0 1')).toBe(false);
});
