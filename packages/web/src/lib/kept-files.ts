// The big files this device keeps to go on without the desktop: the Engine, and Maia-3. In the browser's
// Cache where it has one. A page on the plain Wi-Fi address has none, and keeps them in IndexedDB.
import { store } from './storage.ts';

export interface KeptFiles {
  match(name: string): Promise<Blob | undefined>;
  put(name: string, file: Blob, headers?: Record<string, string>): Promise<void>;
}

/** `box` names what the files belong to: files of another version have another box. */
export async function keptFiles(box: string): Promise<KeptFiles> {
  if ('caches' in globalThis) {
    const cache = await caches.open(box);
    return {
      match: async (name) => (await cache.match(name))?.blob(),
      put: (name, file, headers = {}) => cache.put(name, new Response(file, { headers: { 'content-type': file.type, ...headers } })),
    };
  }
  const key = (name: string) => `file:${box}:${name}`;
  return {
    async match(name) {
      const kept = await store.get<{ type: string; data: ArrayBuffer }>(key(name));
      return kept && new Blob([kept.data], { type: kept.type });
    },
    async put(name, file) {
      // Safari has lost the content of Blobs kept in IndexedDB.
      await store.set(key(name), { type: file.type, data: await file.arrayBuffer() });
      if (!(await store.get(key(name)))) throw new Error('This browser didn’t keep the file.');
    },
  };
}

/** Forgets what older versions kept: every box whose name starts so, but this one. */
export async function forgetBoxes(start: string, keep: string): Promise<void> {
  if ('caches' in globalThis) {
    for (const name of await caches.keys()) if (name.startsWith(start) && name !== keep) await caches.delete(name);
  } else await store.forget(`file:${start}`, `file:${keep}:`);
}
