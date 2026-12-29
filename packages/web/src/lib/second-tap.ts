import { tick } from 'svelte';

/** Longer than any double tap, and shorter than it takes to read what has just come up. */
const SECOND_TAP = 800;

/**
 * Resolves once a second tap on the button just pressed can no longer come, for a screen where the next step takes
 * that button's place. It counts from when the change is drawn: a slow device can take as long as that before.
 */
export async function pastSecondTap(): Promise<void> {
  await tick();
  await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
  await new Promise((over) => setTimeout(over, SECOND_TAP));
}

/** Two taps in one place within this time were one intention: a double tap, or a tap that seemed to have missed. */
const ONE_INTENTION_MS = 500;
/** How long somebody takes to see that the screen is another one, and to hold back a tap already on its way. */
const NOTICED_MS = 350;
/** Two taps of a finger on the same thing land this close together. */
const SAME_PLACE_PX = 30;

let last: { on: Element | null; says: string; x: number; y: number; at: number } | undefined;

/** What the Player has just tapped, for a change that begins with it. */
export const justTapped = (): Element | undefined => (last?.on && performance.now() - last.at < 100 ? last.on : undefined);

/**
 * Lets a tap do only what stood under the finger when the Player decided on it. A second tap often lands on
 * what the first one brought there: `Hint` became `Show the solution`, and the way back from a screen the way
 * back from the one before. Such a tap does nothing, and neither does one on a screen that is already
 * another while the picture of the old one is still in sight (`inOne`). The same button twice stays two presses.
 * The board's squares have rules of their own (Board.svelte). Keys are never held back.
 */
export function onePerIntention(): void {
  // The last screen that a tap brought, by which tap, and when it was there.
  let by: typeof last;
  let there = -Infinity;
  new MutationObserver(() => {
    if (document.body.ariaBusy) by = justTapped() && last;
    else there = performance.now();
  }).observe(document.body, { attributeFilter: ['aria-busy'] });
  addEventListener('click', (e) => {
    if (!e.detail || !(e.target instanceof Element)) return;
    const field = e.target.closest<HTMLInputElement>('input, select, textarea');
    // A tap on a label comes a second time, on its field.
    const on = field?.labels?.[0] ?? e.target.closest('a, button, summary, label') ?? field;
    const says = on?.ariaLabel ?? on?.textContent ?? '';
    const now = performance.now();
    const before = last;
    const near = before && Math.hypot(e.clientX - before.x, e.clientY - before.y) < SAME_PLACE_PX;
    const soon = before && (now - before.at < ONE_INTENTION_MS || (before === by && now - there < NOTICED_MS));
    const squares = on?.matches('.sq') && before?.on?.matches('.sq');
    if (document.body.ariaBusy || (near && soon && !squares && (on !== before.on || says !== before.says))) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    last = { on, says, x: e.clientX, y: e.clientY, at: now };
  }, true);
}
