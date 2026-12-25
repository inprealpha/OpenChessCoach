// Numbers that players read, and how strong the opponents are, were measured with this Engine, this
// Maia-3 and these thresholds. Another one makes them wrong, and no other test would notice.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GRADE_THRESHOLDS } from '../../packages/shared/src/grader.ts';
import { PACKED_NAME } from '../../packages/shared/src/maia/weights.ts';
import { DESKTOP_ENGINE, SWEEP_DEPTH } from '../../packages/backend/src/engine/service.ts';

const MEASURED_WITH = {
  stockfish: '18.0.8',
  review: { depth: 16, multiPv: 5 },
  sweepDepth: 10,
  thresholds: { Inaccuracy: 0.1, Mistake: 0.2, Blunder: 0.3 },
  maia: 'maia3-5m-10ab0eee-1',
};

const MEASURE_AGAIN = `Measure these again, then change MEASURED_WITH. Each page says how it was done:
  how strong each opponent plays       docs/research/human-opponent.md, low-ratings.md, level-from-moves.md
  Winning Chances                      docs/research/winning-chances.md
  "6 in 10 go wrong here too"          docs/research/how-common-is-a-mistake.md
  which move is hardest to answer      docs/research/testing-moves.md
  what is typical in a Play question   docs/research/play-questions.md
  which moment a Review opens on       docs/research/opening-moment.md`;

it('the Engine, Maia-3 and the thresholds are the ones the app’s numbers were measured with', () => {
  const { version } = JSON.parse(readFileSync(new URL('../../node_modules/stockfish/package.json', import.meta.url), 'utf8')) as { version: string };
  const now = { stockfish: version, review: DESKTOP_ENGINE, sweepDepth: SWEEP_DEPTH, thresholds: GRADE_THRESHOLDS, maia: PACKED_NAME };
  expect(now, MEASURE_AGAIN).toEqual(MEASURED_WITH);
});
