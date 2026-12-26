// A finger that lands beside the square it was aimed at.
import { describe, expect, it } from 'vitest';
import { meantCell, REACH } from '../src/lib/finger.ts';

/** The cell meant by a touch at x, y when only `cells` make sense, written "col,row". */
const meant = (x: number, y: number, reach: number, ...cells: string[]): string => {
  const { col, row } = meantCell(x, y, reach, (c, r) => cells.includes(`${c},${r}`));
  return `${col},${row}`;
};

describe('meantCell', () => {
  it.each([['pickUp', REACH.pickUp], ['putDown', REACH.putDown]])('goes to the square beside the touch up to %s, on each side and no further', (_, reach) => {
    const [inside, outside] = [reach - 0.01, reach + 0.01];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const from = (d: number): [number, number] => [3.5 + dx * (0.5 + d), 3.5 + dy * (0.5 + d)];
      expect(meant(...from(inside), reach, '3,3')).toBe('3,3');
      expect(meant(...from(outside), reach, '3,3')).toBe(`${3 + dx},${3 + dy}`);
    }
  });

  it('keeps the touched square when it makes sense, however near another one is', () => {
    expect(meant(3.99, 3.5, 0.25, '3,3', '4,3')).toBe('3,3');
  });

  it('doesn’t guess between two squares', () => {
    expect(meant(3.95, 3.05, 0.1, '4,3', '3,2')).toBe('3,3');
  });

  it('measures a corner straight across', () => {
    expect(meant(4.08, 4.08, 0.1, '3,3')).toBe('4,4');
    expect(meant(4.06, 4.06, 0.1, '3,3')).toBe('3,3');
  });

  it('leaves the middle of a square alone, so a tap there still puts the piece down', () => {
    const around = ['2,2', '3,2', '4,2', '2,3', '4,3', '2,4', '3,4', '4,4'];
    for (const x of [3.11, 3.5, 3.89]) for (const y of [3.11, 3.5, 3.89]) {
      for (const one of around) expect(meant(x, y, REACH.putDown, one)).toBe('3,3');
    }
  });

  it('never leaves the board', () => {
    expect(meant(0.02, 0.02, 0.25)).toBe('0,0');
    expect(meantCell(7.99, 7.99, 0.25, (c, r) => c > 7 || r > 7)).toEqual({ col: 7, row: 7 });
  });
});
