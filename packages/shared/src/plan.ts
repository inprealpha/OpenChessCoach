// The plan the Player asked the Coach for and said yes to: its steps in order, one for each time they sit down. No days: who
// misses one would be behind. It stands on the main menu, one step at a time, until they drop it or keep another.
import type { Start } from './coach/types.ts';

/** `name`: how the Coach's list of starts calls it, and what the Player reads. The desktop finds what it opens anew each time: “Review: your last loss” is another game by then. */
export interface PlanStep { name: string; start: Start }

/** With one step it is a piece of advice, and that has its button. */
export const PLAN_STEPS = { from: 2, to: 7 };

export interface Plan {
  /** The steps they have begun, and those that need no doing any more, such as a Lesson finished meanwhile. */
  done: string[];
  /** The one that is next, and those after it. */
  next: PlanStep[];
}
