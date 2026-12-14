/** A cropped file or rank at the edge can turn one move into another.
 * Leave the label's space in the track. Hide only partial labels, keeping
 * keyboard order intact. Repeat on drag and as the font metrics change. */
export function arrangeStrip(list: HTMLElement, selector: string, moveFocus = false) {
  const selected = selector ? list.querySelector<HTMLElement>(selector) : null;
  function showLabels() {
    const { left, right } = list.getBoundingClientRect();
    const buttons = [...list.querySelectorAll('button')];
    const clipped = buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return rect.left < left - 1 || rect.right > right + 1;
    });
    buttons.forEach((button, i) => button.toggleAttribute('data-cut', clipped[i]));
    list.toggleAttribute('data-past', list.scrollLeft > 1);
  }

  function center(button: HTMLElement) {
    list.scrollLeft = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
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

  if (moveFocus && selected && list.contains(document.activeElement)) selected.focus({ preventScroll: true });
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
