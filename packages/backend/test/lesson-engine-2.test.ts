// The Engine check on every Lesson, second half (see lesson-engine.ts).
import { describe } from 'vitest';
import { checkEveryOtherLesson } from './lesson-engine.ts';

describe('the Engine check', () => {
  checkEveryOtherLesson(2);
});
