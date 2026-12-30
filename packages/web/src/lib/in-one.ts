import { tick } from 'svelte';
import { justTapped } from './second-tap.ts';

/**
 * How long the Player keeps seeing what was there before. Nearly every answer comes sooner; the words
 * for a wait, and a board without its pieces, then never show for an instant. In the simulated
 * iPhone, on a busy machine, most screens had theirs after 220 to 315 ms. Much longer, and a tap would
 * seem to have missed.
 */
const HOLD_MS = 400;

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
  // It stays as it looks under the finger, or a tap that takes a moment would seem to have missed.
  const tapped = justTapped();
  tapped?.classList.add('tapped');
  document.body.ariaBusy = 'true';
  document.documentElement.classList.add('held');
  const { ready, finished, updateCallbackDone } = document.startViewTransition(async () => {
    document.documentElement.classList.remove('held');
    try {
      changed = change();
      await Promise.race([changed, new Promise((resolve) => setTimeout(resolve, HOLD_MS))]);
      await tick();
    } finally {
      tapped?.classList.remove('tapped');
      if (now === changes) document.body.ariaBusy = null;
    }
  });
  // Rejected when another change comes before the browser has shown this one, which is fine.
  for (const end of [ready, finished]) end.catch(() => undefined);
  await updateCallbackDone;
  await changed;
}
