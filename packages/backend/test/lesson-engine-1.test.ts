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

  it('fails on a tempting move that costs nothing, unless the Lesson plays it', async () => {
    const lesson = lessons.find((l) => l.id === 'blunder-check') as LessonData;
    const broken = structuredClone({ ...lesson, parts: lesson.parts.filter((p) => p.tempting?.uci === p.mainLine[0]) });
    expect(broken.parts).toHaveLength(1);
    const engine = await createNodeEngine(1);
    expect(await engineCheck(engine, broken, VERIFY_ENGINE.depth)).toEqual([]);
    broken.parts[0]!.mainLine[0] = 'h2g3';
    expect(await engineCheck(engine, broken, VERIFY_ENGINE.depth)).toEqual([expect.stringMatching(/^blunder-check part 1 tempting Rxe4 at depth 10: only (Best|Good)$/)]);
  });
});
