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
  last = undefined;
  let placed: HTMLElement | undefined;
  const place = (): void => {
    if (placed?.isConnected && document.activeElement === placed) return;
    if (main.contains(document.activeElement)) return stop();
    placed = [...main.querySelectorAll('h1')].find(seen);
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

/** The button or field the Player used last, while it still has the focus or has just lost its place. */
let last: HTMLElement | undefined;

/**
 * Keeps the keyboard's place in a Review when the button just used goes away or is switched off: the
 * focus goes to the board, or without one to the screen's heading, instead of back to the top of the
 * page. Only for a screen that puts the focus somewhere itself at once or not at all: one that waits
 * for the Engine or the Coach first would find it taken. Returns what stops it.
 */
export function keepPlace(main: HTMLElement): () => void {
  let frame = 0;
  const remember = (e: Event): void => {
    last = e.target instanceof Element ? e.target.closest<HTMLElement>('button, a, input, select, textarea, [tabindex]') ?? undefined : undefined;
  };
  const check = (): void => {
    const gone = last && (!last.isConnected || last.matches(':disabled'));
    if (!gone || (document.activeElement && document.activeElement !== document.body && document.activeElement !== last)) return;
    last = undefined;
    const to = [...main.querySelectorAll<HTMLElement>('.board')].find(seen) ?? [...main.querySelectorAll('h1')].find(seen);
    if (!to) return;
    if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
    to.focus({ preventScroll: true });
  };
  const watch = new MutationObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(check);
  });
  watch.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  for (const e of ['focusin', 'pointerdown', 'click']) main.addEventListener(e, remember);
  return () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    for (const e of ['focusin', 'pointerdown', 'click']) main.removeEventListener(e, remember);
  };
}

function seen(el: Element): boolean {
  return el.getClientRects().length > 0;
}
