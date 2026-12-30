// The offline store: IndexedDB holds the pairing token, the cached game list, an
// Engine Game in progress and the queue of Engine Games finished while the desktop was away.
import { forgetDrafts } from './board-draft.ts';
import { inMemory, WORK } from './in-memory.ts';
const DB_NAME = 'ai-chess-coach';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      req.result.onclose = () => { dbPromise = undefined; };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  }).catch((error) => {
    dbPromise = undefined;
    throw error;
  });
  return dbPromise;
}

/** Safari can drop the connection while the app is in the background, sometimes without saying so: then it is opened once more. */
async function begin(mode: IDBTransactionMode, options?: IDBTransactionOptions): Promise<IDBTransaction> {
  try {
    return inTurn((await open()).transaction(STORE, mode, options));
  } catch {
    dbPromise = undefined;
    return inTurn((await open()).transaction(STORE, mode, options));
  }
}

/** How long a transaction may wait for its turn. */
const TURN_MS = 2_000;
/** Once one has waited in vain, the next ones give up sooner, or a screen that reads five things waits ten seconds. */
const TURN_AGAIN_MS = 250;
let inVain = false;
/** Transactions of this tab that have started: what waits behind them gets its turn. */
let underWay = 0;

/**
 * Gives a transaction up when it can't start. An iPhone puts a tab in the background to sleep, even
 * while it writes, and every other tab then waits for that write: a second tab stood at “Connecting
 * to your desktop…” until the first was closed. Given up, it counts as storage that is turned off.
 */
function inTurn(tx: IDBTransaction): IDBTransaction {
  let waited = 0;
  const watch = setInterval(() => {
    // Asleep or behind its own tab's write, nothing is wrong. Counted in steps, as a tab that wakes finds all its time gone.
    if (underWay || document.visibilityState === 'hidden') return;
    waited += TURN_AGAIN_MS;
    if (waited < (inVain ? TURN_AGAIN_MS : TURN_MS)) return;
    clearInterval(watch);
    inVain = true;
    tx.abort();
    // Safari makes the page wait for this event too, until the other tab is done.
    tx.dispatchEvent(new Event('abort'));
  }, TURN_AGAIN_MS);
  let started = false;
  const over = () => {
    clearInterval(watch);
    if (started) underWay--;
  };
  tx.addEventListener('complete', over);
  tx.addEventListener('abort', over);
  // Asked first, and answered once the transaction has its turn, however long its own work then takes.
  tx.objectStore(STORE).get('').onsuccess = () => {
    clearInterval(watch);
    inVain = false;
    started = true;
    underWay++;
  };
  return tx;
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = await begin(mode);
  return new Promise((resolve, reject) => {
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    // A commit can abort even after every individual request succeeded.
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
  });
}

/** Change related entries together, seeing any writes other tabs committed first.
 * Unlike a replaceable cache, a save must reject on failure, even after put succeeds.
 * The callback runs synchronously while the transaction is still open. */
export async function editStore<T>(
  keys: string[],
  edit: (get: <V>(key: string) => V | undefined, set: (key: string, value: unknown) => void) => T,
): Promise<T> {
  const tx = await begin('readwrite', { durability: 'strict' });
  return new Promise((resolve, reject) => {
    const kv = tx.objectStore(STORE);
    const reads = new Map(keys.map((key) => [key, kv.get(key)]));
    let result: T;
    reads.get(keys.at(-1)!)!.onsuccess = () => {
      try {
        result = edit((key) => reads.get(key)!.result, (key, value) => {
          if (value === undefined) kv.delete(key);
          else kv.put(value, key);
        });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('Save failed'));
  });
}

type Edit<T> = Parameters<typeof editStore<T>>[1];

/** Changes this browser refused to store, oldest first. They are made again on what is stored by then, which another tab may have changed. */
let refused: { keys: string[]; edit: Edit<unknown> }[] = [];
let working: Promise<unknown> = Promise.resolve();

/**
 * Like editStore, for the Player's own work, which must go on where the browser refuses to store it:
 * then the change lasts until the tab closes. `edit` runs again until it is stored, so it only
 * depends on what it reads.
 */
export function editWork<T>(keys: string[], edit: Edit<T>): Promise<T> {
  const task = working.then(async () => {
    const all = [...new Set([...refused.flatMap((r) => r.keys), ...keys])];
    const attempt: Edit<T> = (get, set) => {
      const changed = new Map<string, unknown>();
      const now: typeof get = (key) => (changed.has(key) ? changed.get(key) as never : get(key));
      const change: typeof set = (key, value) => {
        changed.set(key, value);
        set(key, value);
      };
      for (const r of refused) r.edit(now, change);
      return edit(now, change);
    };
    try {
      const result = await editStore(all, attempt).catch(() => editStore(all, attempt));
      refused = [];
      inMemory.clear();
      return result;
    } catch {
      const stored = new Map(await Promise.all(all.map(async (key) => [key, await fromDisk(key)] as const)));
      const result = attempt((key) => stored.get(key) as never, (key, value) => void inMemory.set(key, value));
      refused.push({ keys, edit });
      return result;
    }
  });
  working = task.catch(() => undefined);
  return task;
}

const fromDisk = (key: string): Promise<unknown> => run<unknown>('readonly', (s) => s.get(key)).catch(() => undefined);

export const store = {
  async get<T>(key: string): Promise<T | undefined> {
    return (inMemory.has(key) ? inMemory.get(key) : await fromDisk(key)) as T | undefined;
  },
  /** For what the app can do without, such as a copy of what the desktop has. The Player's own work goes through editWork. */
  async set(key: string, value: unknown): Promise<void> {
    try {
      await run('readwrite', (s) => s.put(structuredClone(value), key));
    } catch {
      // A full disk or private browsing can refuse it.
    }
  },
  /** Drops every entry whose key starts with `start`, except those that start with `keep`. */
  async forget(start: string, keep: string): Promise<void> {
    const keys = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys()).catch(() => []);
    for (const key of keys.map(String)) if (key.startsWith(start) && !key.startsWith(keep)) await run('readwrite', (s) => s.delete(key)).catch(() => undefined);
  },
};

// Private to one pairing in this browser, so replaced atomically with it, including when this
// origin is used by a new desktop: the Reviews kept for reading offline, the second chances, the
// Player's rating on the opponents' scale, what is known about their level and the openings they get.
const KEPT_REVIEWS = 'saved-reviews';
/** The Player's second chances kept for when the desktop can't be reached, and the tries it doesn't have yet. */
export const KEPT_CHANCES = 'chances';
export const CHANCE_TRIES = WORK.chances;
/** The newest game, where this device fetched it by itself. */
export const GAME_HERE = 'game-here';
const PRIVATE_KEYS = [KEPT_REVIEWS, KEPT_CHANCES, CHANCE_TRIES, GAME_HERE, 'opponentScaleRating', 'levelRecord', 'ownOpenings', 'winners', 'letGo', 'somebody'];
const TOKEN_KEY = 'chess-coach.token';

function clearPrivate(s: IDBObjectStore): void {
  forgetDrafts();
  s.delete('games');
  s.delete('profile');
  for (const key of PRIVATE_KEYS) s.delete(key);
  refused = refused.filter((r) => !r.keys.some((key) => PRIVATE_KEYS.includes(key)));
  for (const key of PRIVATE_KEYS) inMemory.delete(key);
}

/** The device token lives in IndexedDB, mirrored in localStorage so it survives either being cleared. */
export async function loadToken(): Promise<string | null> {
  const fromLocal = safeLocal(() => localStorage.getItem(TOKEN_KEY));
  if (fromLocal) return fromLocal;
  return (await store.get<string>('token')) ?? null;
}

// A sleeping tab can wake with yesterday's localStorage view while the
// desktop is replacing its pairing. Change the mirror inside the serialised
// transaction. If IndexedDB is unavailable the mirror can be the only copy.
export async function saveToken(token: string, replacing?: string | null): Promise<boolean> {
  // A launch link can finish pairing after another tab has already replaced
  // this session. That newer pairing and its private records must win together.
  const newer = (value: unknown) => replacing !== undefined && !!value && value !== replacing;
  const changed = () => newer(safeLocal(() => localStorage.getItem(TOKEN_KEY)));
  let superseded = false;
  let mirrored = false;
  const mirror = () => {
    mirrored = true;
    safeLocal(() => localStorage.setItem(TOKEN_KEY, token));
  };
  try {
    await run('readwrite', (s) => {
      const device = s.get('token');
      device.onsuccess = () => {
        superseded = newer(device.result) || changed();
        if (superseded) return;
        s.put(token, 'token').onsuccess = mirror;
        clearPrivate(s);
      };
      return device;
    });
  } catch {
    if (!mirrored && !superseded) {
      superseded = changed();
      if (!superseded) mirror();
    }
  }
  return !superseded;
}

/** Retire only the rejected pairing. A late refusal must not erase the
 * replacement pairing, its localStorage mirror or its private records. */
export async function clearToken(rejected: string): Promise<void> {
  let checked = false;
  const remove = () => safeLocal(() => {
    if (localStorage.getItem(TOKEN_KEY) === rejected) localStorage.removeItem(TOKEN_KEY);
  });
  try {
    await run('readwrite', (s) => {
      const device = s.get('token');
      device.onsuccess = () => {
        checked = true;
        if (!device.result || device.result === rejected) remove();
        if (device.result !== rejected) return;
        s.delete('token');
        clearPrivate(s);
      };
      return device;
    });
  } catch {
    if (!checked) remove();
  }
}

function safeLocal<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/** The Reviews kept for reading offline. A failed write or deletion rejects, so the caller
 * decides what it means. An old tab can never put a snapshot back after a
 * correction, a reset or a change of pairing. No additional token is stored. */
export async function openKeptReviews(paired: string | null) {
  if (!paired || await loadToken() !== paired) throw new Error('No pairing');
  const db = await open();
  interface Snapshot { revision: string; data?: unknown }
  // Treat malformed snapshots as unreadable, even when IndexedDB returns a
  // different clone on each read. They can be forgotten without being loaded.
  const revision = (row: Snapshot | undefined) =>
    row === undefined ? undefined : typeof row?.revision === 'string' ? row.revision : null;
  function access(next?: { expected: string | null | undefined; value: Snapshot }): Promise<Snapshot | undefined> {
    return new Promise((resolve, reject) => {
      const tx = inTurn(db.transaction(STORE, next ? 'readwrite' : 'readonly'));
      const kv = tx.objectStore(STORE);
      const device = kv.get('token');
      const current = kv.get(KEPT_REVIEWS);
      current.onsuccess = () => {
        // A replacement pairing may have reached only localStorage if its
        // IndexedDB write failed. Already-open tabs must also check the mirror.
        const mirror = safeLocal(() => localStorage.getItem(TOKEN_KEY));
        if (device.result !== paired || (mirror && mirror !== paired) || (next && revision(current.result) !== next.expected)) {
          tx.abort();
          return;
        }
        if (next) kv.put(next.value, KEPT_REVIEWS);
      };
      tx.onabort = () => reject(tx.error ?? new Error('The pairing or the kept Reviews changed'));
      tx.oncomplete = () => resolve(next?.value ?? current.result);
    });
  }
  const snapshot = await access();
  let expected = revision(snapshot);
  return {
    data: expected === null ? null : snapshot?.data,
    async save(revision: string, data?: unknown) {
      // Keep only a fresh revision when forgetting everything. Even a tab from
      // before the first opt-in is stale after the record has been cleared.
      await access({ expected, value: data === undefined ? { revision } : { revision, data } });
      expected = revision;
    },
  };
}
