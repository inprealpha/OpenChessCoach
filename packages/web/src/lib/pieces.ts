import type { BoardPiece } from '@chess-coach/shared/chess';

type Name = `${BoardPiece['color']}-${BoardPiece['role']}`;

// A small picture for each piece, and not one that all are cut from: browsers decode a large picture beside
// the page, anew for each size, and a board's first frames then had squares and no pieces.
const files = import.meta.glob<string>('../pieces/*.webp', { eager: true, import: 'default' });

const hold = () => new Map(Object.entries(files).map(([path, src]) => [path.slice('../pieces/'.length, -'.webp'.length) as Name, Object.assign(new Image(), { src })]));

/** Held for as long as the page is open: a browser lets go of a picture that nothing on the page uses, and the next board waits for it. */
let pictures = hold();
// On the first visit the service worker takes over a moment later, and Chromium then loads every picture anew.
navigator.serviceWorker?.addEventListener('controllerchange', () => (pictures = hold()));

export function pictureOf(name: Name): string {
  return pictures.get(name)!.src;
}

/** Done when a piece can be drawn at once, or never will be. */
export const piecesDrawn: Promise<unknown> = Promise.all([...pictures.values()].map((picture) => picture.decode().catch(() => undefined)));

if (location.search.includes('shelf')) {
  const shelf = document.createElement('div');
  shelf.setAttribute('aria-hidden', 'true');
  shelf.style.cssText = 'position:fixed;right:0;bottom:0;display:flex;opacity:.01;pointer-events:none;z-index:-1';
  for (const picture of pictures.values()) {
    picture.style.cssText = 'width:1px;height:1px';
    shelf.append(picture);
  }
  document.body.append(shelf);
}
