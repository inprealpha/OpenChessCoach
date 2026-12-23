import type { Page } from '@playwright/test';

/**
 * Listens as a screen reader does: it hears new words only in a live region that was already on the
 * page, because most screen readers miss a region that arrives with its words in it. Call it before
 * the page loads; the function returned gives what was heard since it was last called.
 */
export async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    const known = new WeakMap<Element, string>();
    const listenAgain = (): void => {
      for (const region of document.querySelectorAll<HTMLElement>('[aria-live="polite"], [role="status"], [role="alert"], [role="log"]')) {
        const words = region.checkVisibility() ? region.innerText.replace(/\s+/g, ' ').trim() : '';
        if (known.has(region) && known.get(region) !== words && words) heard.push(words);
        known.set(region, words);
      }
    };
    new MutationObserver(listenAgain).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard.splice(0));
}
