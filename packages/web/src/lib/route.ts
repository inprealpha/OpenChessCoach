// How the hash router reads a link: #/menu, #/lesson/italian-game, #/review/12?ply=9 ...
export type Route = { name: string; params: string[]; query: Record<string, string> };

/** A link typed or cut off by hand can hold a lone %. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseRoute(hash: string): Route {
  const [path = '', search = ''] = hash.replace(/^#\/?/, '').split('?');
  // The pairing link (#pair=CODE) opens the app at its root once the code is used.
  if (path.startsWith('pair=')) return { name: '', params: [], query: {} };
  const [name = '', ...params] = path.split('/').filter(Boolean).map(decoded);
  return { name, params, query: Object.fromEntries(new URLSearchParams(search)) };
}

/**
 * What makes it another screen: the app then builds it anew (App.svelte), and the router holds the old one in sight until
 * the new one has its content. The rest of the address only says where on the screen.
 */
export function screenOf({ name, params, query }: Route): string {
  const asks = name === 'engine-game' ? ['side', 'fen', 'moves', 'opening', 'somebody'] : name === 'second-chances' ? ['game'] : [];
  return JSON.stringify([name, params, asks.map((ask) => query[ask])]);
}
