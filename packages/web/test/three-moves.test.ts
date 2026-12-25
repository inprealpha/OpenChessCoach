// What is said about three moves to judge, over every one that ships.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { losesSomething } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../../backend/src/new-positions.ts';
import { whatItLoses } from '../src/lib/wrong-try.ts';

it('says of every losing move what goes, and never that it only misses a chance', () => {
  const all = (file.positions as unknown as NewPosition[]).filter((p) => p.three);
  const list = new NewPositions(all);
  for (const m of all.flatMap((p) => list.get(p.position)!.three!).filter(losesSomething)) {
    expect(whatItLoses(m), `${m.move.fenBefore} ${m.move.san}`).toMatch(/ loses | can take it\.| takes the | which takes | down\b| checkmate/);
    expect(whatItLoses(m)).not.toMatch(/ misses /);
  }
});
