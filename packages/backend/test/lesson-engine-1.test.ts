// The Engine check on every Lesson, first half (see lesson-engine.ts), and that it can fail.
import { describe, expect, it } from 'vitest';
import { engineCheck, type LessonData } from '@chess-coach/shared/content/lessons';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';
import { checkEveryOtherLesson, lessons } from './lesson-engine.ts';

describe('the Engine check', () => {
  checkEveryOtherLesson(1);

  it('fails on a move that loses a piece', async () => {
    const broken = structuredClone(lessons.find((l) => l.id === 'italian-game') as LessonData);
    const node = broken.parts[0]?.nodes.find((n) => n.decision && n.main === 'f1c4');
    if (!node) throw new Error('no Bc4 decision');
    Object.assign(node, { main: 'f1a6', mainSan: 'Ba6' });
    const failures = await engineCheck(await createNodeEngine(1), broken, VERIFY_ENGINE.depth);
    expect(failures).toEqual([expect.stringMatching(/^italian-game part 1 Ba6 at depth 10: (Inaccuracy|Mistake|Blunder)$/)]);
  });
});
