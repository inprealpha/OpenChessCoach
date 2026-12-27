/** How long a piece takes to slide to its new square, as on Lichess. */
export const SLIDE_MS = 180;

/** Resolves once a move just played has landed and has been seen, for a board that then goes back to another position. */
export const moveSeen = (): Promise<void> => new Promise((seen) => setTimeout(seen, 2 * SLIDE_MS));
