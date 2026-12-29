// The one picture that every piece is cut from (Piece.svelte). Held and decoded from the start: otherwise a
// board's first frames have squares and no pieces.
export const PIECES = '/pieces/ivory.webp';

const picture = new Image();
picture.src = PIECES;
/** Done when a piece can be drawn at once, or never will be. */
export const piecesDrawn: Promise<void> = picture.decode().catch(() => undefined);
