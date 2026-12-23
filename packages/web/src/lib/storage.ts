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

// Private to one pairing, so they go with it: second chances, and the practice answers older versions
// kept in this browser, which nothing reads now (ADR 0016).
/** The Player's second chances kept for when the desktop can't be reached, and the tries it doesn't have yet. */
export const KEPT_CHANCES = 'chances';
export const CHANCE_TRIES = 'chance-tries';
const PRACTICE_KEYS = [KEPT_CHANCES, CHANCE_TRIES, 'reasoning-practice', 'reply-practice'];
const TOKEN_KEY = 'chess-coach.token';

function clearPractice(s: IDBObjectStore): void {
  for (const key of PRACTICE_KEYS) s.delete(key);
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
