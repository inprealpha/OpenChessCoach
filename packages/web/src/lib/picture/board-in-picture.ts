// A board as read from a picture, and the position it becomes once the Player says who is to move.
// A picture can't tell that, nor always from which side it is seen.
import { otherSide, type Side } from '@chess-coach/shared/chess';
import { readPosition } from '@chess-coach/shared/setup';
import { flipPlacement, placementToFen, resolveOrientation } from '@scoriiu/fenshot';

export interface BoardInPicture {
  /** A FEN's first part, read as if White were at the bottom. */
  placement: string;
  /** How sure each square is, 0 to 1, from the picture's bottom left, row by row upwards. */
  confidences: number[];
  /** The side at the bottom, by the numbers along the board's edge, where they can be read. */
  numbered?: Side | undefined;
  /** The board alone, cut out of the picture. */
  cut: Blob;
}

/**
 * Where the network is less sure than this, the Player is asked. Of 160 screenshots like those of Lichess and
 * chess.com one had a wrong square, and this asked about it; it asked about a right one in 8 others. At 0.9 that was 62.
 */
const SURE = 0.8;
/** With more to ask than this, it is no board, or none that can be read. */
const MOST_ASKED = 8;

/** The 64 squares as in the picture, from the top left: a FEN's letter for a piece, "1" for none. */
const spread = (placement: string): string[] => [...placement.replace(/\//g, '').replace(/\d/g, (n) => '1'.repeat(Number(n)))];
const joined = (squares: readonly string[]): string =>
  Array.from({ length: 8 }, (_, row) => squares.slice(row * 8, row * 8 + 8).join('').replace(/1+/g, (empty) => String(empty.length))).join('/');

/** The name of a place in the picture, counted from its top left. */
export function squareAt(place: number, bottom: Side): string {
  const [column, row] = [place % 8, Math.floor(place / 8)];
  return bottom === 'white' ? `${'abcdefgh'[column]}${8 - row}` : `${'hgfedcba'[column]}${row + 1}`;
}

export interface PictureReading {
  squares: string[];
  /** The places in `squares` the Player is asked about. */
  unsure: number[];
  bottom: Side;
  /** Neither the numbers nor the pawns said which side is at the bottom. */
  eitherSide: boolean;
  cut: Blob;
}

/** What was read, or undefined when too little of it can be trusted. */
export function readingOf(found: BoardInPicture | null): PictureReading | undefined {
  if (!found) return undefined;
  const squares = spread(found.placement);
  const unsure = squares.flatMap((_, place) => (found.confidences[(7 - Math.floor(place / 8)) * 8 + (place % 8)]! < SURE ? [place] : []));
  const reading = {
    squares,
    unsure,
    bottom: found.numbered ?? resolveOrientation(found.placement).orientation,
    eitherSide: !found.numbered && !(squares.includes('P') && squares.includes('p')),
    cut: found.cut,
  };
  const possible = sidesToMove(reading, reading.bottom).length > 0;
  // A page without a board can look like an empty one with a letter taken for a king. One king may be among the squares to put right.
  const mendable = unsure.length > 0 && /k/i.test(found.placement) && squares.filter((piece) => piece !== '1').length > 1;
  if (unsure.length > MOST_ASKED || (!possible && !mendable)) return undefined;
  return reading;
}

/** The position with `toMove` to move, or undefined when no game can reach it. */
export function positionOf(squares: readonly string[], bottom: Side, toMove: Side): string | undefined {
  const seen = joined(squares);
  try {
    return readPosition(placementToFen(bottom === 'white' ? seen : flipPlacement(seen), toMove === 'white' ? 'w' : 'b')).startFen;
  } catch {
    return undefined;
  }
}

/** Who can be to move: one side alone when it is in check. First the side at the bottom, which is mostly the Player's own. */
export function sidesToMove({ squares }: Pick<PictureReading, 'squares'>, bottom: Side): Side[] {
  return [bottom, otherSide(bottom)].filter((side) => positionOf(squares, bottom, side));
}
