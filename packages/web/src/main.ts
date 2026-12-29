import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { api } from './lib/api.svelte.ts';
import { keepEngineHere } from './lib/engine/engine.svelte.ts';
import { watchTextSize } from './lib/large-text.ts';
import { maiaOnDevice } from './lib/maia/on-device.svelte.ts';

const started = api.init();
watchTextSize();
// Safari on an iPhone shows `:active` only on a page that listens for touches.
document.addEventListener('touchstart', () => undefined, { passive: true });
mount(App, { target: document.getElementById('app') as HTMLElement });

// The Engine first, then the rest of the app: a service worker in control means that everything it
// takes to play without the desktop is on this device. One file at a time also leaves the Player's
// first move, which waits for the same Engine, all of a slow connection.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void started
    .then(keepEngineHere)
    .then((kept) => (kept ? navigator.serviceWorker.register('/sw.js') : undefined))
    // Last, as the app plays without it: what makes a rated opponent play like a person.
    .then(() => maiaOnDevice.keep())
    .catch(() => undefined);
}

// A tab left open across an update still runs the previous build, and the update took its Lesson
// and Puzzle chunks away: reload to fetch the new app. At most once a minute, so a chunk that
// stays out of reach can't reload the page in a loop. A chunk also fails when the desktop is out
// of reach, and without a service worker to serve the app a reload would then land on the
// browser's error page, so the desktop has to answer first.
window.addEventListener('vite:preloadError', reloadAfterUpdate);
window.addEventListener('missing-content', reloadAfterUpdate);
function reloadAfterUpdate(): void {
  try {
    const last = Number(sessionStorage.getItem('reloadedForUpdate') ?? 0);
    if (Date.now() - last < 60_000) return;
  } catch {
    return;
  }
  const reachable = navigator.serviceWorker?.controller
    ? Promise.resolve(true)
    : fetch('/', { cache: 'no-store' }).then((r) => r.ok, () => false);
  void reachable.then((ok) => {
    if (!ok) return;
    try {
      sessionStorage.setItem('reloadedForUpdate', String(Date.now()));
    } catch {
      return;
    }
    location.reload();
  });
}
