import { router } from '../router.svelte.ts';

interface Brought { picture: File; question: string }
let brought: Brought | undefined;

/** Takes a picture given where there is no board, and what was typed beside it, to the Board. */
export function toBoard(picture: File, question: string): void {
  brought = { picture, question };
  router.go('board');
}

/** Once: coming back to the Board later doesn't read it again. */
export function takeBrought(): Brought | undefined {
  const taken = brought;
  brought = undefined;
  return taken;
}
