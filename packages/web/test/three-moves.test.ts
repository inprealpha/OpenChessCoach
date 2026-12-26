// What is said about three moves to judge, over every one that ships.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { negateScore, winningChances } from '@chess-coach/shared/grader';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../../backend/src/new-positions.ts';
import { losesLater, staysBehind } from '../../../data-prep/behind-later.ts';
import { whatItLoses } from '../src/lib/wrong-try.ts';

const all = (file.positions as unknown as NewPosition[]).filter((p) => p.three);
const list = new NewPositions(all);
const scoreOf = (kept: number | string) => (typeof kept === 'number' ? { cp: kept } : { mate: Number(kept.slice(1)) });
const moves = all.flatMap((p) => list.get(p.position)!.three!);

it('calls no move safe beside a line that shows something taken for good', () => {
  for (const { move, replies } of moves.filter((m) => !losesSomething(m))) {
    expect(staysBehind(move.side, move.fenBefore, move.fenAfter, replies, 5), `${move.fenBefore} ${move.san}`).toBe(false);
  }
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
