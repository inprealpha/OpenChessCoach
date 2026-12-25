// A Board belongs to the current tab. Keep the typed question local to it.
import type { Side } from '@chess-coach/shared/chess';
import type { MoveGrade } from '@chess-coach/shared/grader';
import type { CoachThread } from './coach.svelte.ts';

interface Moves { moves: string[]; cursor: number }
export interface BoardDraft extends Moves {
  startFen: string;
  grades: (MoveGrade | undefined)[];
  question: string;
  orientation: Side;
  chosen: Side;
  variation?: Moves;
}

const KEY = 'board-draft';
/** The draft, where the browser refuses storage. */
let fallback: string | undefined;

export function readDraft(): BoardDraft | undefined {
  try {
    const raw = fallback ?? sessionStorage.getItem(KEY);
    if (!raw) return;
    const draft = JSON.parse(raw) as BoardDraft;
    if (typeof draft.question === 'string' && Number.isInteger(draft.cursor) &&
        Array.isArray(draft.moves) && Array.isArray(draft.grades)) return draft;
  } catch {
    // Storage can be disabled, or an older draft can have a different shape.
  }
  return undefined;
}

export function keepDraft(draft: BoardDraft): boolean {
  const raw = JSON.stringify(draft);
  try {
    sessionStorage.setItem(KEY, raw);
    fallback = undefined;
    return true;
  } catch {
    fallback = raw;
    return false;
  }
}

interface Conversation { thread: CoachThread; tab: string }
let conversation: Conversation | undefined;

/** The conversation on the Board outlives the screen: the Player can leave while the Coach answers. */
export function keepConversation(on: Conversation): void {
  conversation = on;
}

export const keptConversation = (): Conversation | undefined => conversation;

export function forgetDrafts(): void {
  conversation?.thread.reset();
  fallback = undefined;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // A browser which refused storage has only the in-memory copy.
  }
}
