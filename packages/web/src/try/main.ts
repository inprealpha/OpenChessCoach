// The page that needs no install: one of the Player's own mistakes to try again, from a Lichess
// username. It is the app's own board, rules and reasons with the browser's Engine, and no desktop:
// `api` is never connected, so everything that would ask the desktop does without it.
import { mount } from 'svelte';
import '../app.css';
import { api } from '../lib/api.svelte.ts';
import Try from './Try.svelte';

// As on the desktop (packages/backend/src/start.ts), so the same moves count as mistakes.
api.engine = { depth: 14, multiPv: 5, singleThread: false };
mount(Try, { target: document.getElementById('app') as HTMLElement });
