// The ADR 0008 Engine check on every Lesson, at the depth verify mode grades at, on the desktop's
// Engine that grades Lesson moves in the app (ADR 0007). The Lesson journeys walk one Lesson of each
// kind in the browser; this covers every decision of every Lesson. data-prep/engine-check.ts adds
// the desktop's depth.
//
// It is the longest check of `npm test`, and a file's tests run one after another, so two files each
// take every other Lesson: lesson-engine-1.test.ts and lesson-engine-2.test.ts.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { engineCheck, type LessonData } from '@chess-coach/shared/content/lessons';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../../data/lessons/${path}`, import.meta.url), 'utf8')) as T;
export const lessons = read<{ id: string }[]>('index.json').map(({ id }) => read<LessonData>(`${id}.json`));

/** Checks every other Lesson: the first, third and so on (1), or the second, fourth and so on (2). */
export function checkEveryOtherLesson(from: 1 | 2): void {
  const half = lessons.filter((_, i) => i % 2 === from - 1);
  it.each(half.map((l) => [l.id, l] as const))('grades every move %s asks for Best or Good', async (_id, lesson) => {
    expect(await engineCheck(await createNodeEngine(1), lesson, VERIFY_ENGINE.depth)).toEqual([]);
  });
}
