// What is said about three moves to judge, over every one that ships.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { readLine } from '@chess-coach/shared/coach/explain';
import { negateScore, winningChances } from '@chess-coach/shared/grader';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../../backend/src/new-positions.ts';
import { behind } from '@chess-coach/shared/material-down';
import { costsMoreThanAPawn, losesLater, staysBehind } from '../../../data-prep/behind-later.ts';
import { markedForNothing, whatItLoses } from '../src/lib/wrong-try.ts';

const all = (file.positions as unknown as NewPosition[]).filter((p) => p.three);
const list = new NewPositions(all);
const scoreOf = (kept: number | string) => (typeof kept === 'number' ? { cp: kept } : { mate: Number(kept.slice(1)) });
const moves = all.flatMap((p) => list.get(p.position)!.three!);

it('calls no move safe beside a line that shows something taken for good', () => {
  for (const { move, replies } of moves.filter((m) => !losesSomething(m))) {
    expect(staysBehind(move.side, move.fenBefore, move.fenAfter, replies, 5), `${move.fenBefore} ${move.san}`).toBe(false);
  }
});

it('calls no move safe that costs more than a pawn: whoever marks it is right', () => {
  const costly = moves.filter((m) => !losesSomething(m) && costsMoreThanAPawn(m.move.side, m.move.fenBefore, m.move.fenAfter, m.replies));
  expect(costly.map((m) => `${m.move.fenBefore} ${m.move.san}`)).toEqual([]);
});

it('calls no move safe that loses a piece later in its line, or that the Engine likes much less once it is played', () => {
  for (const { position, best, three } of all) {
    const before = scoreOf(best[0]![1]);
    for (const { move, replies } of list.get(position)!.three!.filter((m) => !losesSomething(m))) {
      const { side, fenBefore, fenAfter, uci, san } = move;
      const after = scoreOf(three!.find((m) => m.uci === uci)!.after[1]);
      expect(winningChances(before) - winningChances(negateScore(after)), `${fenBefore} ${san}`).toBeLessThan(0.15);
      expect(losesLater(side, fenBefore, fenAfter, replies, negateScore(after)), `${fenBefore} ${san}`).toBe(false);
    }
  }
});

it('says of every losing move what goes, and never that it only misses a chance', () => {
  for (const m of moves.filter(losesSomething)) {
    expect(whatItLoses(m), `${m.move.fenBefore} ${m.move.san}`).toMatch(/ loses | can take it\.| takes the | which takes | down\b| checkmate/);
    expect(whatItLoses(m)).not.toMatch(/ misses /);
  }
});

it('never says that nothing goes after a safe move the Player marked: the pawn they saw may go', () => {
  const said = moves.filter((m) => !losesSomething(m)).map((m) => {
    const { side, fenBefore, fenAfter, san } = m.move;
    const words = markedForNothing(m);
    // Of Black's answers to 9. c3, Nxe4 is the best at depth 22, and it takes a pawn.
    const [last, end] = readLine(fenAfter, m.replies).slice(-2).map((p) => behind(side, p.fenAfter) > behind(side, fenBefore));
    expect(words, `${fenBefore} ${san}`).toBe(last && end ? 'You marked it. It can cost a pawn, but that is no Mistake.' : 'You marked it, but it is no Mistake.');
    return words;
  });
  expect(said.filter((w) => / cost a pawn/.test(w)).length).toBeGreaterThan(20);
  const c3 = moves.find((m) => m.move.san === 'c3' && m.move.fenBefore.startsWith('r1b1k2r/1pp1qppp/p2b1n2/2p1N3/3PPB2/'))!;
  expect(markedForNothing(c3)).toMatch(/ can cost a pawn/);
});
