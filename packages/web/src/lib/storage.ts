// The offline store (ADR 0003): IndexedDB holds the pairing token, the cached game list, an
// Engine Game in progress and the queue of Engine Games finished while the desktop was away.
const DB_NAME = 'ai-chess-coach';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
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
const PRACTICE_KEYS = { reasoning: 'reasoning-practice', reply: 'reply-practice' };
export type PracticeSlot = keyof typeof PRACTICE_KEYS;
const TOKEN_KEY = 'chess-coach.token';

function clearPractice(s: IDBObjectStore): void {
  for (const key of Object.values(PRACTICE_KEYS)) s.delete(key);
}

/** The device token lives in IndexedDB, mirrored in localStorage so it survives either being cleared. */
export async function loadToken(): Promise<string | null> {
  const fromLocal = safeLocal(() => localStorage.getItem(TOKEN_KEY));
  if (fromLocal) return fromLocal;
  return (await store.get<string>('token')) ?? null;
}

export async function saveToken(token: string): Promise<void> {
  safeLocal(() => localStorage.setItem(TOKEN_KEY, token));
  try {
    await run('readwrite', (s) => {
      const device = s.put(token, 'token');
      clearPractice(s);
      return device;
    });
  } catch {
    // As for other cached data, pairing still works without IndexedDB.
  }
}

/** A sleeping tab can hear that its pairing was revoked after another tab
 * has already paired again. Only retire the rejected pairing and its answers. */
export async function clearToken(rejected: string): Promise<void> {
  safeLocal(() => {
    if (localStorage.getItem(TOKEN_KEY) === rejected) localStorage.removeItem(TOKEN_KEY);
  });
  try {
    await run('readwrite', (s) => {
      const device = s.get('token');
      device.onsuccess = () => {
        if (device.result !== rejected) return;
        s.delete('token');
        clearPractice(s);
      };
      return device;
    });
  } catch {
    // A storage failure cannot keep this tab paired.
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
