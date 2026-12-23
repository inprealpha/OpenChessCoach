// The Engine's files on this device. The page fetches them itself instead of leaving that to the
// Worker, so it can tell a slow download from one that has stopped, and each is fetched once: a first
// move and the copy kept for playing without the desktop share it.
import { ENGINE_CACHE, ENGINE_FILES } from 'virtual:engine-files';

/** The Stockfish build with several search threads, and the one for browsers without them. */
export type EngineBuild = 'stockfish-18-lite' | 'stockfish-18-lite-single';

/** How long a download may go without a single byte before it counts as stopped. */
export const STALLED_MS = 20_000;

/** Fetches a file however long it takes, as long as bytes keep arriving. */
export async function download(url: string, stalledMs = STALLED_MS, headers: Record<string, string> = {}): Promise<Blob> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(new Error('The download stopped.')), stalledMs);
  };
  alive();
  try {
    const res = await fetch(url, { signal: abort.signal, headers });
    if (!res.ok || !res.body) throw new Error(`The desktop answered ${res.status}.`);
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      alive();
    }
    return new Blob(chunks, { type: res.headers.get('content-type') ?? '' });
  } finally {
    clearTimeout(timer);
  }
}

const underWay = new Map<string, Promise<Blob>>();
/** The files being kept on this device: held until they are written down, so nobody downloads them again meanwhile. */
const keeping = new Set<string>();

/** A file of the Engine, from this device when it is kept here. Whoever asks while it downloads waits for the same download. */
function engineFile(name: string): Promise<Blob> {
  let file = underWay.get(name);
  if (!file) {
    file = kept(name).then((hit) => hit ?? download(`${import.meta.env.BASE_URL}engine/${name}`));
    underWay.set(name, file);
    // Not held in memory afterwards, and a failed download can be tried again.
    const forget = () => underWay.delete(name);
    file.then(() => keeping.has(name) || forget(), forget);
  }
  return file;
}

/** The Engine itself, as a Worker takes it: 7 MB, so everything that can be slow about starting it. */
export function engineCode(build: EngineBuild): Promise<Blob> {
  return engineFile(`${build}.wasm`);
}

/** Browsers give storage only to https pages and to the desktop itself, as with the service worker. */
const storage = (): CacheStorage | undefined => ('caches' in globalThis ? caches : undefined);

async function kept(name: string): Promise<Blob | undefined> {
  const hit = await storage()?.match(`/engine/${name}`, { cacheName: ENGINE_CACHE }).catch(() => undefined);
  return hit?.blob();
}

/**
 * Keeps one build on this device, so the Engine also starts without the desktop. False when the
 * files that came aren't the ones this version of the app was built with: right after an update the
 * previous version's service worker still answers, and what it gives must not be kept as the new one.
 */
export async function keepEngine(build: EngineBuild): Promise<boolean> {
  const cache = await storage()?.open(ENGINE_CACHE);
  if (!cache) return false;
  const missing: string[] = [];
  for (const name of [`${build}.js`, `${build}.wasm`]) {
    if (!(await cache.match(`/engine/${name}`))) missing.push(name);
  }
  // Asked for together: a first move could otherwise finish its own download of the Engine while the
  // small script is still being written down, and the Engine would be downloaded a second time here.
  for (const name of missing) keeping.add(name);
  try {
    const files = missing.map((name) => ({ name, coming: engineFile(name) }));
    for (const { name, coming } of files) {
      const file = await coming;
      if ((await sha256(file)) !== ENGINE_FILES[name]) return false;
      // An isolated page only runs a Worker whose script says it is isolated too, as the desktop's answer does.
      const headers = { 'content-type': file.type, 'cross-origin-embedder-policy': 'require-corp' };
      await cache.put(`/engine/${name}`, new Response(file, { headers }));
    }
  } finally {
    for (const name of missing) {
      keeping.delete(name);
      underWay.delete(name);
    }
  }
  return true;
}

async function sha256(file: Blob): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}
