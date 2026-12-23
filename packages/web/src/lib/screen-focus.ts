/** How long a screen that loads its content has to show its heading. */
const PATIENCE_MS = 10_000;

/**
 * Moves the focus to the heading of the screen just opened. The link that led here went with the last
 * screen, or stands in the app's header: without this, a screen reader says nothing about the new
 * screen and Tab starts from the top of the page again. A screen that puts the focus somewhere itself
 * keeps it there. While the screen loads its heading can be drawn anew, so the focus follows it until
 * the Player does something. Returns what stops that.
 */
export function focusScreen(main: HTMLElement): () => void {
  let placed: HTMLElement | undefined;
  const place = (): void => {
    if (placed?.isConnected && document.activeElement === placed) return;
    if (main.contains(document.activeElement)) return stop();
    placed = [...main.querySelectorAll('h1')].find((h) => h.getClientRects().length);
    if (!placed) return;
    placed.tabIndex = -1;
    placed.focus({ preventScroll: true });
  };
  const watch = new MutationObserver(place);
  const stop = (): void => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    watch.disconnect();
    for (const e of ['keydown', 'pointerdown']) removeEventListener(e, stop, true);
  };
  const timer = setTimeout(() => stop(), PATIENCE_MS);
  // After a frame, so the screen's own focus comes first.
  const frame = requestAnimationFrame(() => {
    watch.observe(main, { childList: true, subtree: true });
    place();
  });
  for (const e of ['keydown', 'pointerdown']) addEventListener(e, stop, true);
  return stop;
}
