import { expect, it } from 'vitest';
import type { PuzzleData } from '@chess-coach/shared/content/puzzles';
import { nextFrom, puzzleSet } from '../src/lib/puzzle-sets.ts';

const puzzle = (id: string, fails?: PuzzleData['fails']) => ({ id, ...(fails ? { fails } : { idea: 'knight-fork' }) }) as PuzzleData;
const working = Array.from({ length: 30 }, (_, i) => puzzle(`works-${i}`));
const failing = Array.from({ length: 30 }, (_, i) => puzzle(`fails-${i}`, ['e5c6', 'b7c6']));
const all = [...failing, ...working];
const forks = puzzleSet('knight-forks');
const ids = (puzzles: PuzzleData[]) => puzzles.map((p) => p.id);

it('shows knight forks that work until eight are solved without a wrong move', () => {
  const eight = ids(working.slice(0, 8));
  expect(nextFrom(forks, all, eight.slice(1), [])).toEqual({ from: working, someFail: false });
  expect(nextFrom(forks, all, eight, ['works-3'])).toEqual({ from: working, someFail: false });
  expect(nextFrom(forks, all, eight, []).someFail).toBe(true);
  // Whoever did them all goes on, however it went.
  expect(nextFrom(forks, all, ids(working), ids(working))).toEqual({ from: failing, someFail: true });
});

it('then gives as many that fail as work, never three of a kind in a row, and all of them in the end', () => {
  const done = ids(working.slice(0, 8));
  const kinds: string[] = [];
  while (done.length < all.length) {
    const [next] = nextFrom(forks, all, done, []).from.filter((p) => !done.includes(p.id));
    kinds.push(next!.fails ? 'f' : 'w');
    done.push(next!.id);
  }
  const mixed = kinds.join('').slice(0, 40);
  expect(mixed.replaceAll('w', '').length).toBe(20);
  expect(mixed).not.toMatch(/fff|www/);
});

it('leaves every other set alone', () => {
  expect(nextFrom(undefined, all, ids(all), [])).toEqual({ from: all, someFail: false });
  expect(nextFrom(puzzleSet('forks'), all, ids(working), [])).toEqual({ from: all, someFail: false });
});
