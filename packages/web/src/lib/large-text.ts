import { tick } from 'svelte';

/** Text this much larger than usual leaves a phone no room for a board and its words at once. */
const LARGE = 1.4;

/**
 * Marks the page (`html.page-scrolls`) while a board screen can't show its board and its words at
 * once, so that it scrolls as a page instead of squeezing the words into a line: in a small window
 * zoomed in to 400%, and on a phone whose text is set large, which no media query can tell. Android's
 * text size and a browser's own font size both show in the measured height of one line.
 */
export function watchTextSize(): void {
  const line = document.createElement('span');
  line.ariaHidden = 'true';
  line.textContent = 'x';
  line.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;font-size:1rem;line-height:1';
  document.body.append(line);
  const phone = matchMedia('(max-width: 559px)');
  const short = matchMedia('(max-height: 400px)');
  const mark = (): void => {
    const large = line.offsetHeight >= 16 * LARGE;
    document.documentElement.classList.toggle('page-scrolls', phone.matches && (short.matches || large));
  };
  new ResizeObserver(mark).observe(line);
  phone.addEventListener('change', mark);
  short.addEventListener('change', mark);
  mark();
}

/**
 * Brings what a board screen says next into view while it scrolls as a page: the board fills the
 * window, and words that arrive under it would go unseen. Clear of the buttons stuck at the foot,
 * with the first line in view where the whole is too tall. Any other board screen shows its words itself.
 */
export async function showWords(words: () => HTMLElement | undefined): Promise<void> {
  await tick();
  const el = words();
  if (!el || !document.documentElement.classList.contains('page-scrolls')) return;
  const buttons = el.closest('.side')?.querySelector<HTMLElement>('.action-bar') ?? el.closest('.folio')?.querySelector<HTMLElement>('.actions');
  const foot = innerHeight - (buttons?.offsetHeight ?? 0);
  const { top, bottom } = el.getBoundingClientRect();
  if (bottom > foot) scrollBy(0, Math.min(bottom - foot, top));
  else if (top < 0) scrollBy(0, top);
}
