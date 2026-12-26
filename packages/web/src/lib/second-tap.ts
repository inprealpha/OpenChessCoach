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
