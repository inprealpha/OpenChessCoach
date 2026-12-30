// A browser may break a line after any button, also one that reads as part of a sentence: the comma after it then begins the
// next line on its own. So the button and what follows it at once stand in one `.with-stop` (app.css).

/** The pieces of a text, each of its buttons with the comma or full stop that follows it, which the next piece then leaves out. */
export function withStops<T extends { text: string }>(pieces: readonly T[], isButton: (piece: T) => boolean): (T & { stop: string })[] {
  const stopOf = (at: number): string => (pieces[at] && isButton(pieces[at]) && /^[^\w\s]+(?=\s|$)/.exec(pieces[at + 1]?.text ?? '')?.[0]) || '';
  return pieces.map((piece, i) => ({ ...piece, text: piece.text.slice(stopOf(i - 1).length), stop: stopOf(i) }));
}
