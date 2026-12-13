import { expect, it } from 'vitest';
import { INITIAL_FEN } from '../src/chess.ts';
import { choosePractice, practiceEvidence, topicAt, type Decision } from '../src/practice.ts';

const decision = (gameId: number, grade: Decision['grade'], previous = 'Nxd4'): Decision =>
  ({ gameId, ply: 7, san: 'Nc3', grade, startFen: INITIAL_FEN, previous });

it('labels the decision before seeing the choice and gives check precedence', () => {
  expect(topicAt('Qxd4+', 7, INITIAL_FEN)).toBe('check');
  expect(topicAt('Qxd4', 7, INITIAL_FEN)).toBe('capture');
  expect(topicAt(null, 1, INITIAL_FEN)).toBe('opening');
  expect(topicAt('Nf3', 2, '8/8/8/8/8/8/8/K5k1 w - - 0 20')).toBeUndefined();
  expect(topicAt('Nf3', 21, INITIAL_FEN)).toBeUndefined();
  expect(choosePractice(practiceEvidence([decision(1, 'Best')]))).toBeNull();
});

it('counts opportunities, prefers repetition across games and retires a focus only on relevant evidence', () => {
  const history = [decision(2, 'Mistake'), decision(2, 'Best'), decision(1, 'Blunder')];
  const other = [decision(3, 'Mistake', 'Qa5+'), decision(3, 'Blunder', 'Bb4+')];
  const plan = (more: Decision[]) => choosePractice(practiceEvidence([...more, ...other, ...history]));
  expect(plan([])).toMatchObject({ topic: 'capture', gamesWithMisses: 2, decisions: 3, misses: 2, cleanSince: 0 });
  expect(plan([decision(4, 'Good'), decision(4, 'Best')])).toMatchObject({ topic: 'capture', cleanSince: 1 });
  expect(plan([decision(5, 'Good'), decision(4, 'Best')])).toMatchObject({ topic: 'check' });
  const clean = [decision(5, 'Good'), decision(4, 'Best'), ...history];
  expect(choosePractice(practiceEvidence(clean))).toMatchObject({ cleanSince: 2 });
  expect(choosePractice(practiceEvidence([decision(6, 'Mistake'), ...clean]))).toMatchObject({ cleanSince: 0 });
});
