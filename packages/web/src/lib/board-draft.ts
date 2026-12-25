// A Board belongs to the current tab. Keep the typed question local to it,
// and never let a position opened by link overwrite the ordinary Board.
import type { Side } from '@chess-coach/shared/chess';
import type { MoveGrade } from '@chess-coach/shared/grader';
import type { CoachThread } from './coach.svelte.ts';

interface Moves { moves: string[]; cursor: number }
export interface BoardDraft extends Moves {
  link?: string;
  startFen: string;
  grades: (MoveGrade | undefined)[];
  question: string;
  orientation: Side;
  chosen: Side;
  variation?: Moves;
}

const key = (link?: string) => link ? 'board-link-draft' : 'board-draft';
const fallback = new Map<string, string>();

export function readDraft(link?: string): BoardDraft | undefined {
  try {
    const raw = fallback.get(key(link)) ?? sessionStorage.getItem(key(link));
    if (!raw) return;
    const draft = JSON.parse(raw) as BoardDraft;
    if (draft.link === link && typeof draft.question === 'string' && Number.isInteger(draft.cursor) &&
        Array.isArray(draft.moves) && Array.isArray(draft.grades)) return draft;
  } catch {
    // Storage can be disabled, or an older draft can have a different shape.
  }
  return undefined;
}

export function keepDraft(draft: BoardDraft): boolean {
  const slot = key(draft.link);
  const raw = JSON.stringify(draft);
  try {
    sessionStorage.setItem(slot, raw);
    fallback.delete(slot);
    return true;
  } catch {
    fallback.set(slot, raw);
    return false;
  }
}

interface Conversation { link?: string; thread: CoachThread; tab: string }
let conversation: Conversation | undefined;

/** The conversation on the Board outlives the screen: the Player can leave while the Coach answers. */
export function keepConversation(on: Conversation): void {
  conversation = on;
}

export const conversationOn = (link?: string): Conversation | undefined => (conversation?.link === link ? conversation : undefined);

export function forgetDrafts(): void {
  conversation?.thread.reset();
  fallback.clear();
  try {
    sessionStorage.removeItem(key());
    sessionStorage.removeItem(key('linked'));
  } catch {
    // A browser which refused storage has only the in-memory copy.
  }
}
