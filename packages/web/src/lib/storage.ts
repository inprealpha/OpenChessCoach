// The offline store (ADR 0003): IndexedDB holds the pairing token, the cached game list, an
// Engine Game in progress and the queue of Engine Games finished while the desktop was away.
import { forgetDrafts } from './board-draft.ts';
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

export const store = {
  async get<T>(key: string): Promise<T | undefined> {
    try {
      return (await run('readonly', (s) => s.get(key))) as T | undefined;
    } catch {
      return undefined;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      await run('readwrite', (s) => s.put(structuredClone(value), key));
    } catch {
      // Private browsing can refuse IndexedDB; the app still works for this session.
    }
  },
  async del(key: string): Promise<void> {
    try {
      await run('readwrite', (s) => s.delete(key));
    } catch {
      // ignore
    }
  },
};

// These answers are private to this pairing in this browser. Replace them
// atomically with the pairing, including when this origin is used by a new desktop.
const PRACTICE_KEYS = { reasoning: 'reasoning-practice', reply: 'reply-practice', reviews: 'saved-reviews' };
export type PracticeSlot = keyof typeof PRACTICE_KEYS;
const TOKEN_KEY = 'chess-coach.token';

function clearPractice(s: IDBObjectStore): void {
  forgetDrafts();
  s.delete('games');
  s.delete('profile');
  for (const key of Object.values(PRACTICE_KEYS)) s.delete(key);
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
  // this session. That newer pairing and its practice must win together.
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
        clearPractice(s);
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
 * replacement pairing, its localStorage mirror or its practice answers. */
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
        clearPractice(s);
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

/** Fixed-size, opt-in practice record. Unlike an offline cache, a failed write or
 * deletion must be visible. An old tab can never put a snapshot back after a
 * correction, a reset or a change of pairing. No additional token is stored. */
export async function openPractice(paired: string | null, slot: PracticeSlot = 'reply') {
  if (!paired || await loadToken() !== paired) throw new Error('No pairing');
  const key = PRACTICE_KEYS[slot];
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
      const current = kv.get(key);
      current.onsuccess = () => {
        // A replacement pairing may have reached only localStorage if its
        // IndexedDB write failed. Already-open tabs must also check the mirror.
        const mirror = safeLocal(() => localStorage.getItem(TOKEN_KEY));
        if (device.result !== paired || (mirror && mirror !== paired) || (next && revision(current.result) !== next.expected)) {
          tx.abort();
          return;
        }
        if (next) kv.put(next.value, key);
      };
      tx.onabort = () => reject(tx.error ?? new Error('The pairing or practice record changed'));
      tx.oncomplete = () => resolve(next?.value ?? current.result);
    });
  }
  const snapshot = await access();
  let expected = revision(snapshot);
  return {
    data: expected === null ? null : snapshot?.data,
    async current() {
      return revision(await access()) === expected;
    },
    async save(revision: string, data?: unknown) {
      // Keep only a fresh revision when forgetting everything. Even a tab from
      // before the first opt-in is stale after the record has been cleared.
      await access({ expected, value: data === undefined ? { revision } : { revision, data } });
      expected = revision;
    },
  };
}
