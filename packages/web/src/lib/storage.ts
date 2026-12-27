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

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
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
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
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

/** Like editStore, for what must go on where the browser refuses to store it: then the change lasts until the tab closes. `edit` may run twice. */
export async function editWork<T>(keys: string[], edit: Parameters<typeof editStore<T>>[1]): Promise<T> {
  try {
    const result = await editStore(keys, (get, set) => {
      // What was refused before goes with it, as soon as there is room again.
      for (const key of keys) if (inMemory.has(key)) set(key, inMemory.get(key));
      return edit((key) => (inMemory.has(key) ? structuredClone(inMemory.get(key)) as never : get(key)), set);
    });
    for (const key of keys) inMemory.delete(key);
    return result;
  } catch {
    const now = new Map(await Promise.all(keys.map(async (key) => [key, structuredClone(await store.get(key))] as const)));
    return edit((key) => now.get(key) as never, (key, value) => void inMemory.set(key, structuredClone(value)));
  }
}

export const store = {
  async get<T>(key: string): Promise<T | undefined> {
    if (inMemory.has(key)) return inMemory.get(key) as T;
    try {
      return (await run('readonly', (s) => s.get(key))) as T | undefined;
    } catch {
      return undefined;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    const copy: unknown = structuredClone(value);
    try {
      await run('readwrite', (s) => s.put(copy, key));
      inMemory.delete(key);
    } catch {
      // A full disk or private browsing can refuse it; the app still works for this session.
      inMemory.set(key, copy);
    }
  },
  async del(key: string): Promise<void> {
    inMemory.delete(key);
    try {
      await run('readwrite', (s) => s.delete(key));
    } catch {
      // ignore
    }
  },
};

// Private to one pairing in this browser, so replaced atomically with it, including when this
// origin is used by a new desktop: the Reviews kept for reading offline, the second chances, the
// Player's rating on the opponents' scale and what is known about their level.
const KEPT_REVIEWS = 'saved-reviews';
/** The Player's second chances kept for when the desktop can't be reached, and the tries it doesn't have yet. */
export const KEPT_CHANCES = 'chances';
export const CHANCE_TRIES = WORK.chances;
const PRIVATE_KEYS = [KEPT_REVIEWS, KEPT_CHANCES, CHANCE_TRIES, 'opponentScaleRating', 'levelRecord'];
const TOKEN_KEY = 'chess-coach.token';

function clearPrivate(s: IDBObjectStore): void {
  forgetDrafts();
  s.delete('games');
  s.delete('profile');
  for (const key of PRIVATE_KEYS) s.delete(key);
  for (const key of ['games', 'profile', ...PRIVATE_KEYS]) inMemory.delete(key);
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
      const tx = db.transaction(STORE, next ? 'readwrite' : 'readonly');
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
