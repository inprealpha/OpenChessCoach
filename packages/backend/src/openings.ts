import { OpeningBook, type OpeningEntry } from '@chess-coach/shared/openings';
import entries from '../../../data/openings.json' with { type: 'json' };

let book: OpeningBook | undefined;
const names = new Set((entries as OpeningEntry[]).map((e) => e.name));

/**
 * The game's opening by its moves, else the PGN's own `header` when it is an opening's name. Anyone can
 * write anything in a PGN, and the opening is the one text of a game the Coach reads.
 */
export function openingName(moves: readonly string[], startFen?: string, header?: string): string {
  book ??= new OpeningBook(entries as OpeningEntry[]);
  return book.name(moves, startFen)?.name ?? (header !== undefined && names.has(header) ? header : 'Unknown opening');
}
