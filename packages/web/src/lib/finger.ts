// Which square a finger meant. A fingertip covers more than a square of a phone's board, so a touch
// often lands just beside the square it was aimed at.

/** How far beside a square a touch still counts for it, in squares. A wrong piece is put down with one more tap, a wrong move can lose a game, so picking up forgives more. */
export const REACH = { pickUp: 0.25, putDown: 0.1 };

/** How far a press may slip, in pixels from where it began, before it is a drag. A finger's is what Chrome on a phone forgives. */
export const FINGER_SLIP = 15;
export const MOUSE_SLIP = 6;

/** How close to the side of the screen, in pixels, a touch is Safari's own swipe back or forward. */
const SIDE = 10;

/**
 * Whether a finger that goes on from `x` may be swiping between pages. Safari tells the page of that
 * touch as of any other, and never that it took it, so a piece dragged from there would be a move
 * nobody made.
 */
export function mayTurnThePage(x: number, screenWidth: number): boolean {
  return x < SIDE || x >= screenWidth - SIDE;
}

/**
 * The square a touch at `x`, `y` meant, both counted in squares from the board's top left corner.
 * The touched square, if it makes sense. If not, the one square that does within `reach`: with two
 * of them it would be a guess. Rows and columns are counted as drawn.
 */
export function meantCell(x: number, y: number, reach: number, makesSense: (col: number, row: number) => boolean): { col: number; row: number } {
  const touched = { col: Math.floor(x), row: Math.floor(y) };
  if (makesSense(touched.col, touched.row)) return touched;
  const near: { col: number; row: number }[] = [];
  for (let row = Math.max(0, touched.row - 1); row <= Math.min(7, touched.row + 1); row++) {
    for (let col = Math.max(0, touched.col - 1); col <= Math.min(7, touched.col + 1); col++) {
      const away = Math.hypot(Math.max(col - x, 0, x - col - 1), Math.max(row - y, 0, y - row - 1));
      if (away <= reach && makesSense(col, row)) near.push({ col, row });
    }
  }
  return near.length === 1 && near[0] ? near[0] : touched;
}
