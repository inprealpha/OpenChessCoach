// The app on the desktop's plain Wi-Fi address (http://192.168…), which is what the QR code opens. Browsers
// give no service worker to such a page, so it couldn't open while the desktop slept. What they do keep
// there is any file whose answer says that it may be kept. So once the whole app has arrived, the page asks
// for its files again with leave to keep them, the page itself last, and from then on it opens from this device.
import { api } from './api.svelte.ts';
import { store } from './storage.ts';

/** `whole`: everything this version needs is on this device. */
export const keptApp = $state({ whole: false });

/** Names this build: every script and style of it has its content in its name. */
const parts = (): string[] => [...document.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')].map((e) => e.getAttribute('src') ?? e.getAttribute('href')!);
const build = (): string => parts().sort().join(' ');

const KEPT = 'keptApp';

/** The desktop lets this one answer be kept (static.ts). */
async function keep(file: string, cache: RequestCache): Promise<void> {
  const answer = await fetch(file, { cache, headers: { 'x-keep': '1' } });
  if (!answer.ok) throw new Error(`The desktop answered ${answer.status}.`);
  await answer.arrayBuffer();
}

/**
 * The page itself. Safari opens an address only from what it kept while opening one, not from what a script
 * fetched (iOS 26.5), so an unseen frame opens it too. Chrome is the other way round.
 */
async function keepPage(): Promise<void> {
  await keep('/', 'reload');
  const frame = document.createElement('iframe');
  frame.hidden = true;
  // None of its scripts run.
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.src = '/';
  // A frame can't send a header.
  document.cookie = 'keep=1; path=/; max-age=60; samesite=strict';
  try {
    await new Promise((done) => {
      frame.onload = done;
      document.body.append(frame);
    });
    if (!frame.contentDocument?.querySelector('script[src^="/assets/"]')) throw new Error('The desktop didn’t answer.');
  } finally {
    document.cookie = 'keep=; path=/; max-age=0';
    frame.remove();
  }
}

/**
 * A kept page opens without asking the desktop, so it is of the version it was kept in: where the desktop has
 * another by now, that one is opened. `started`: the code of a pairing link is used by then, and won't be lost.
 */
export async function newestApp(started: Promise<void>): Promise<void> {
  keptApp.whole = (await store.get<string>(KEPT)) === build();
  try {
    const page = await (await fetch('/', { cache: 'no-store' })).text();
    if (!page.includes('/assets/') || parts().every((part) => page.includes(part))) return;
    await started;
    await keepPage();
    window.dispatchEvent(new Event('newer-app'));
  } catch {
    // Without the desktop, the version kept here is the one to use.
  }
}

/** Keeps the app on this device, or what the browser has dropped of it since. */
export async function keepByHeaders(): Promise<void> {
  await api.whenOnline();
  const same = (await store.get<string>(KEPT)) === build();
  const files = (await (await fetch('/files.json', { cache: 'no-store' })).json()) as string[];
  // A name in /assets/ always has the same content. Any other file may have changed with the version.
  for (const file of files) if (file !== '/') await keep(file, same || file.startsWith('/assets/') ? 'default' : 'reload');
  // Last: a page kept before its files would open and then stop halfway.
  await keepPage();
  await store.set(KEPT, build());
  keptApp.whole = true;
}
