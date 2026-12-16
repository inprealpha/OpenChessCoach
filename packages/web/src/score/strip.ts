/** A cropped file or rank at the edge can turn one move into another.
 * Leave the label's space in the track. Hide only partial labels, keeping
 * keyboard order intact. Repeat on drag and as the font metrics change. */
export function arrangeStrip(list: HTMLElement, selector: string, moveFocus = false) {
  const selected = selector ? list.querySelector<HTMLElement>(selector) : null;
  // A trial can follow several game moves before it branches. Keep the
  // first different move at the left edge as the rest of the line scrolls.
  const anchor = list.querySelector<HTMLElement>('[data-anchor]');
  const gap = 14; // width of the ellipsis after the pinned move
  function showLabels() {
    const { left, right } = list.getBoundingClientRect();
    const edge = anchor?.getBoundingClientRect().right ?? left;
    const skipped = (anchor?.nextElementSibling?.getBoundingClientRect().left ?? edge) < edge - 1;
    const buttons = [...list.querySelectorAll('button')];
    const clipped = buttons.map(button => {
      const rect = button.getBoundingClientRect();
      const start = skipped && anchor !== button ? edge + gap : left;
      return rect.left < start - 1 || rect.right > right + 1;
    });
    buttons.forEach((button, i) => button.toggleAttribute('data-cut', clipped[i]));
    list.toggleAttribute('data-skipped', skipped);
  }

  function center(button: HTMLElement) {
    if (button === anchor) list.scrollLeft = 0; // Measure its in-flow position before it sticks.
    const follows = anchor && (anchor.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
    const inset = follows ? anchor.offsetWidth + gap : 0;
    let start = button.offsetLeft - (list.clientWidth - button.offsetWidth - inset) / 2;
    // When the very next turn is also a key moment, keep its dot and
    // whole label in reach alongside the wider Before/After label.
    const next = button.nextElementSibling?.nextElementSibling;
    if (next instanceof HTMLButtonElement && next.classList.contains('moment')) {
      const edge = next.offsetLeft + next.offsetWidth + 1 - list.clientWidth;
      if (edge <= button.offsetLeft) start = Math.max(start, edge);
    }
    list.scrollLeft = start;
  }

  function reveal() {
    if (selected) center(selected);
    else list.scrollLeft = 0;
    showLabels();
  }

  function focus(e: FocusEvent) {
    const button = e.target;
    if (button instanceof HTMLButtonElement && button.hasAttribute('data-cut')) {
      center(button);
      showLabels();
    }
  }

  if (moveFocus && list.contains(document.activeElement)) {
    // Home shows the position before move one. Keep focus on the first
    // visible move instead of leaving it on a hidden button at the end.
    (selected ?? list.querySelector('button'))?.focus({ preventScroll: true });
  }
  reveal();
  const resize = new ResizeObserver(reveal);
  resize.observe(list);
  if (selected) resize.observe(selected);
  list.addEventListener('scroll', showLabels);
  list.addEventListener('focusin', focus);
  return () => {
    resize.disconnect();
    list.removeEventListener('scroll', showLabels);
    list.removeEventListener('focusin', focus);
  };
}
