import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { api } from './lib/api.svelte.ts';
import { keepEngineHere } from './lib/engine/engine.svelte.ts';
import { watchWhatGoesOn } from './lib/goes-on.ts';
import { keepByHeaders, newestApp } from './lib/keep-app.svelte.ts';
import { watchTextSize } from './lib/large-text.ts';
import { maiaOnDevice } from './lib/maia/on-device.svelte.ts';
import { onePerIntention } from './lib/second-tap.ts';

const started = api.init();
watchTextSize();
onePerIntention();
watchWhatGoesOn();
// Safari on an iPhone shows `:active` only on a page that listens for touches.
document.addEventListener('touchstart', () => undefined, { passive: true });
mount(App, { target: document.getElementById('app') as HTMLElement });

// The Engine first, then the rest of the app: a service worker in control means that everything it
// takes to play without the desktop is on this device. One file at a time also leaves the Player's
// first move, which waits for the same Engine, all of a slow connection.
// The desktop's plain Wi-Fi address may have no service worker, and keeps the app another way.
if (import.meta.env.PROD) {
  const keepApp: () => Promise<unknown> = 'serviceWorker' in navigator ? () => navigator.serviceWorker.register('/sw.js') : keepByHeaders;
  if (!('serviceWorker' in navigator)) void newestApp(started);
  const keepAll = async (): Promise<void> => {
    if (!(await keepEngineHere())) return;
    await keepApp();
    // Last, as the app plays without it: what makes a rated opponent play like a person.
    await maiaOnDevice.keep();
  };
  void started.then(async () => {
    // A busy desktop, or a phone put away meanwhile, breaks a download off.
    for (let wait = 15_000; ; wait *= 2) {
      try {
        return await keepAll();
      } catch {
        await new Promise((r) => setTimeout(r, wait));
        await api.whenOnline();
      }
    }
  });
}

// A tab left open across an update still runs the previous build, and the update took its Lesson
// and Puzzle chunks away: reload to fetch the new app. At most once a minute, so a chunk that
// stays out of reach can't reload the page in a loop. A chunk also fails when the desktop is out
// of reach, and without a service worker to serve the app a reload would then land on the
// browser's error page, so the desktop has to answer first.
window.addEventListener('vite:preloadError', reloadAfterUpdate);
window.addEventListener('missing-content', reloadAfterUpdate);
window.addEventListener('newer-app', reloadAfterUpdate);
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
