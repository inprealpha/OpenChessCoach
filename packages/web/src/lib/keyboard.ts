/**
 * Whether a phone's keyboard covers part of the page. Safari shortens only the visual viewport for it,
 * and `innerHeight` with that: the height of the page's root is the one that stays.
 */
function covers(viewport: VisualViewport): boolean {
  return viewport.scale === 1 && viewport.height < document.documentElement.clientHeight - 100;
}

const typing = (): boolean => !!document.activeElement?.matches('input, textarea, [contenteditable]');

/**
 * Tells the page's styles what a phone's keyboard leaves in sight: `--visible-height` and
 * `--visible-top` stand on the root while it is open, with the class `typing`. Safari says that the keyboard has gone only once
 * it is off the screen, and a board fitted to the last strip above it then grew in a second jump, so
 * they go as soon as nobody types any more. `onfit` hears of each change while it is open. Returns
 * what stops it.
 */
export function followKeyboard(onfit: (viewport: VisualViewport) => void): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => undefined;
  const { style, classList } = document.documentElement;
  const fit = (): void => {
    const open = covers(viewport) && typing();
    classList.toggle('typing', open);
    if (!open) {
      style.removeProperty('--visible-height');
      style.removeProperty('--visible-top');
      return;
    }
    style.setProperty('--visible-height', `${viewport.height}px`);
    style.setProperty('--visible-top', `${viewport.offsetTop}px`);
    onfit(viewport);
  };
  // After the event, or another box that takes the focus wouldn't have it yet.
  const later = (): void => void setTimeout(fit);
  fit();
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  addEventListener('focusin', fit);
  addEventListener('focusout', later);
  return () => {
    viewport.removeEventListener('resize', fit);
    viewport.removeEventListener('scroll', fit);
    removeEventListener('focusin', fit);
    removeEventListener('focusout', later);
  };
}
