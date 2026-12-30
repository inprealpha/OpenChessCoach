import { tick } from 'svelte';

/** Longer than any double tap, and shorter than it takes to read what has just come up. */
const SECOND_TAP = 800;

/**
 * Resolves once a second tap on the button just pressed can no longer come, for a screen where the next step takes
 * that button's place. Meanwhile that step takes no pointer (`pointer-events: none`), rather than a press it ignores. It counts from when the change is drawn: a slow device can take as long as that before.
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
 * And a press does what stood under the finger when it went down, though the page may have moved it before the
 * finger came up: the browser would press what is there now, or nothing.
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
  // What a press began on, and where that stood.
  let begun: { on: HTMLElement; stood: DOMRect; x: number; y: number } | undefined;
  addEventListener('pointerdown', (e) => {
    const on = e.target instanceof Element && e.target.closest<HTMLElement>('a, button, summary');
    begun = on && !on.matches('.sq') ? { on, stood: on.getBoundingClientRect(), x: e.clientX, y: e.clientY } : undefined;
  }, true);
  addEventListener('click', (e) => {
    if (!e.detail || !(e.target instanceof Element)) return;
    const press = begun;
    begun = undefined;
    const field = e.target.closest<HTMLInputElement>('input, select, textarea');
    // A tap on a label comes a second time, on its field.
    const under = field?.labels?.[0] ?? e.target.closest('a, button, summary, label') ?? field;
    // Who slides off a button means to let it be.
    const moved = press && under !== press.on && Math.hypot(e.clientX - press.x, e.clientY - press.y) < SAME_PLACE_PX && standsElsewhere(press) ? press.on : undefined;
    const on = moved ?? under;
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
    if (moved) {
      e.preventDefault();
      e.stopImmediatePropagation();
      // Gone from the page, it has nothing left to do.
      if (moved.isConnected) moved.click();
    }
  }, true);
}

function standsElsewhere({ on, stood }: { on: HTMLElement; stood: DOMRect }): boolean {
  const { top, left } = on.getBoundingClientRect();
  return top !== stood.top || left !== stood.left;
}
