import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/lib/route.ts';
import { wayBack } from '../src/lib/way-back.ts';

const directly = { href: '#/lessons', text: 'Lessons' };
const from = (here: string, ...trail: string[]) => {
  const { text, steps } = wayBack(parseRoute(here), trail, directly);
  return [text, steps];
};

describe('the way back', () => {
  it('is the screen before, by its name', () => {
    expect(from('#/puzzles/safe-moves', '#/')).toEqual(['Menu', 1]);
    expect(from('#/puzzles/safe-moves', '#/puzzles', '#/')).toEqual(['Puzzles', 1]);
    expect(from('#/puzzles', '#/second-chances?game=3')).toEqual(['Back', 1]);
  });
  it('passes over more of the same screen', () => {
    expect(from('#/lesson/a', '#/lesson/b', '#/lesson/c', '#/puzzles/safe-moves', '#/')).toEqual(['Safe moves', 3]);
    expect(from('#/puzzles/fork', '#/puzzles', '#/menu')).toEqual(['Menu', 2]);
  });
  it('is the screen’s own when nothing led here, or only a form already sent', () => {
    expect(from('#/lesson/a')).toEqual(['Lessons', undefined]);
    expect(from('#/lesson/a', '#/lesson/b')).toEqual(['Lessons', undefined]);
    expect(from('#/review/3', '#/games/paste')).toEqual(['Lessons', undefined]);
    expect(from('#/lesson/a', '#/first-run')).toEqual(['Lessons', undefined]);
  });
});
