import { readFileSync } from 'node:fs';
import { failingIdea } from '@chess-coach/shared/content/idea-puzzles';
import { expect, it } from 'vitest';
import type { PuzzleData, PuzzleFile } from '@chess-coach/shared/content/puzzles';
import { nextFrom, puzzleSet } from '../src/lib/puzzle-sets.ts';

const puzzle = (id: string, fails?: PuzzleData['fails']) => ({ id, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5'], ...(fails ? { fails } : { idea: 'knight-fork' }) }) as PuzzleData;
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

it('mixes in pieces that only look free the same way, and keeps the two apart', () => {
  const board = { fen: 'k7/p7/8/3n4/8/5B2/8/K7 b - - 0 1', moves: ['a7a6', 'a1b1'] };
  const free = working.map((p) => ({ ...p, id: `free-${p.id}`, idea: 'free-piece' as const }));
  const looksFree = failing.map((p) => ({ ...p, ...board, id: `not-${p.id}`, fails: ['f3d5', 'a8b8'] as [string, string] }));
  const set = puzzleSet('free-pieces')!;
  const every = [...all, ...free, ...looksFree];
  expect(every.filter(set.has)).toEqual([...free, ...looksFree]);
  expect(every.filter(forks!.has)).toEqual(all);
  expect(nextFrom(set, [...free, ...looksFree], ids(free.slice(0, 7)), [])).toEqual({ from: free, someFail: false });
  expect(nextFrom(set, [...free, ...looksFree], ids(free.slice(0, 8)), []).someFail).toBe(true);
});

it('leaves every other set alone', () => {
  expect(nextFrom(undefined, all, ids(all), [])).toEqual({ from: all, someFail: false });
  expect(nextFrom(puzzleSet('forks'), all, ids(working), [])).toEqual({ from: all, someFail: false });
});

it('a set’s Puzzles are about its own idea, whether it works or fails there', () => {
  const themePuzzles = (JSON.parse(readFileSync(new URL('../../../data/theme-puzzles.json', import.meta.url), 'utf8')) as PuzzleFile).puzzles;
  for (const [id, idea] of [['knight-forks', 'knight-fork'], ['free-pieces', 'free-piece']] as const) {
    const set = puzzleSet(id)!;
    const mine = themePuzzles.filter(set.has);
    expect(mine.length).toBeGreaterThan(100);
    for (const p of mine) expect(p.fails ? failingIdea(p) : p.idea, p.id).toBe(idea);
  }
});
