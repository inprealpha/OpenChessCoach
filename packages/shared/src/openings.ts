// Names a game's opening from Lichess's chess-openings data, by position so transpositions count.
import { INITIAL_FEN, playLine, playUci, positionKey } from './chess.ts';

export interface OpeningEntry {
  eco: string;
  name: string;
  /** Moves in UCI, space-separated. */
  uci: string;
}

/** What people call an opening: "Italian Game", without the variations after it, which take three lines on a phone. */
export const openingFamily = (name: string): string => name.split(':')[0]!;

export class OpeningBook {
  private readonly byPosition = new Map<string, OpeningEntry>();

  constructor(entries: readonly OpeningEntry[]) {
    // Most lines begin like others. Playing each beginning once takes a third of the time, and nothing else gets an answer meanwhile.
    const reached = new Map([['', INITIAL_FEN]]);
    const after = (moves: string): string => {
      const known = reached.get(moves);
      if (known !== undefined) return known;
      const last = moves.lastIndexOf(' ');
      const fen = playUci(after(moves.slice(0, Math.max(last, 0))), moves.slice(last + 1))!.fenAfter;
      reached.set(moves, fen);
      return fen;
    };
    for (const e of entries) {
      const key = positionKey(after(e.uci));
      const existing = this.byPosition.get(key);
      if (!existing || e.uci.length < existing.uci.length) this.byPosition.set(key, e);
    }
  }

  /** The deepest named position the game reaches, if any. */
  name(moves: readonly string[], startFen: string = INITIAL_FEN): OpeningEntry | undefined {
    if (startFen !== INITIAL_FEN) return undefined;
    let found: OpeningEntry | undefined;
    for (const m of playLine(startFen, moves.slice(0, 40))) {
      const hit = this.byPosition.get(positionKey(m.fenAfter));
      if (hit) found = hit;
    }
    return found;
  }
}
