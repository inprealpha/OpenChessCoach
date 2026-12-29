import { tick } from 'svelte';

/**
 * How long the Player keeps seeing what was there before. Nearly every answer comes sooner; the words
 * for a wait, and a board without its pieces, then never show for an instant. Much longer, and a tap
 * would seem to have missed.
 */
const HOLD_MS = 300;

let changes = 0;

/**
 * Goes from one state of the page to another in one step, however many `change` takes: the browser
 * keeps its picture of the page until `change` is done, and then shows the new one whole, without a
 * fade (app.css). For a change that empties the page while it waits for an answer.
 */
export async function inOne(change: () => Promise<unknown>): Promise<void> {
  if (!('startViewTransition' in document)) return void (await change());
  let changed: Promise<unknown> | undefined;
  const now = ++changes;
  document.body.ariaBusy = 'true';
  const { ready, finished, updateCallbackDone } = document.startViewTransition(async () => {
    changed = change();
    await Promise.race([changed, new Promise((resolve) => setTimeout(resolve, HOLD_MS))]);
    await tick();
    if (now === changes) document.body.ariaBusy = null;
  });
  // Rejected when another change comes before the browser has shown this one, which is fine.
  for (const end of [ready, finished]) end.catch(() => undefined);
  await updateCallbackDone;
  await changed;
}
