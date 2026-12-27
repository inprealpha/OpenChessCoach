/**
 * Whether a phone's keyboard covers part of the page. Safari shortens only the visual viewport for it,
 * and `innerHeight` with that: the height of the page's root is the one that stays.
 */
export function keyboardOpen(viewport: VisualViewport): boolean {
  return viewport.scale === 1 && viewport.height < document.documentElement.clientHeight - 100;
}
