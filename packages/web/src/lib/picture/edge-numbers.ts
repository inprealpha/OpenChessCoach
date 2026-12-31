// From which side a board is seen, by the numbers 1 to 8 along its edge. In an endgame the pieces don't tell:
// the board on the screen looks the same as the picture either way, so nobody would notice.
import type { Side } from '@chess-coach/shared/chess';
import { rgbaToGray, type BoardCorners, type GrayImage } from '@scoriiu/fenshot';

/** A digit cut out to its edges and drawn on GRID × GRID points, and its width as a share of its height. */
export interface Glyph {
  ink: Float32Array;
  width: number;
}
const GRID = 12;

interface Box { x0: number; y0: number; x1: number; y1: number }

/**
 * The one mark in `box` that is about as tall as a number is, by the size of a square. A piece or the board's own edge
 * reaches the box's border, or is too large.
 */
export function glyphIn({ data, width, height }: GrayImage, box: Box, square: number): Glyph | undefined {
  const [left, top] = [Math.max(0, Math.round(box.x0)), Math.max(0, Math.round(box.y0))];
  const [w, h] = [Math.min(width, Math.round(box.x1)) - left, Math.min(height, Math.round(box.y1)) - top];
  if (w < 4 || h < 6) return undefined;
  const at = (x: number, y: number) => data[(top + y) * width + left + x]!;
  const values = Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w)));
  const ground = values.toSorted((a, b) => a - b)[values.length >> 1]!;
  const off = values.map((v) => Math.abs(v - ground));
  let best: { cells: number[]; box: Box; ink: number } | undefined;
  // The darkest marks first, then fainter ones: beside a black piece a pale number hardly differs from its square.
  const strongest = Math.max(...off);
  for (const share of [0.5, 0.2]) {
    const least = Math.max(14, strongest * share);
    const seen = new Uint8Array(w * h);
    for (let start = 0; start < off.length; start++) {
      if (seen[start] || off[start]! < least) continue;
      const cells = [start];
      seen[start] = 1;
      const found = { x0: w, y0: h, x1: 0, y1: 0 };
      let ink = 0;
      for (const cell of cells) {
        const [x, y] = [cell % w, Math.floor(cell / w)];
        ink += off[cell]!;
        found.x0 = Math.min(found.x0, x);
        found.x1 = Math.max(found.x1, x + 1);
        found.y0 = Math.min(found.y0, y);
        found.y1 = Math.max(found.y1, y + 1);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [nx, ny] = [x + dx, y + dy];
            const next = ny * w + nx;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[next] || off[next]! < least) continue;
            seen[next] = 1;
            cells.push(next);
          }
        }
      }
      const [tall, wide] = [found.y1 - found.y0, found.x1 - found.x0];
      if (tall < 5 || tall < square * 0.08 || tall > square * 0.34 || wide > tall || wide < tall * 0.15) continue;
      if (found.y1 === h || found.x1 === w) continue;
      if (!best || ink > best.ink) best = { cells, box: found, ink };
    }
    if (best) break;
  }
  if (!best) return undefined;
  const { x0, y0, x1, y1 } = best.box;
  const strong = Math.max(...best.cells.map((cell) => off[cell]!));
  const ink = new Float32Array(GRID * GRID);
  for (let row = 0; row < GRID; row++) {
    for (let column = 0; column < GRID; column++) {
      const [x, y] = [x0 + ((column + 0.5) * (x1 - x0)) / GRID - 0.5, y0 + ((row + 0.5) * (y1 - y0)) / GRID - 0.5];
      const [fx, fy] = [Math.floor(x), Math.floor(y)];
      const value = (cx: number, cy: number) => Math.min(1, off[Math.min(h - 1, Math.max(0, cy)) * w + Math.min(w - 1, Math.max(0, cx))]! / strong);
      ink[row * GRID + column] = (value(fx, fy) * (fx + 1 - x) + value(fx + 1, fy) * (x - fx)) * (fy + 1 - y)
        + (value(fx, fy + 1) * (fx + 1 - x) + value(fx + 1, fy + 1) * (x - fx)) * (y - fy);
    }
  }
  return { ink, width: (x1 - x0) / (y1 - y0) };
}

/** 1 to 8 as this device draws them, to compare with. */
export function drawnDigits(): Glyph[][] {
  const side = 60;
  const canvas = new OffscreenCanvas(side, side).getContext('2d')!;
  return ['36px sans-serif', 'bold 36px sans-serif'].map((font) => Array.from('12345678', (digit) => {
    canvas.fillStyle = 'white';
    canvas.fillRect(0, 0, side, side);
    canvas.fillStyle = 'black';
    canvas.font = font;
    canvas.fillText(digit, 15, 45);
    return glyphIn(rgbaToGray(canvas.getImageData(0, 0, side, side).data, side, side), { x0: 0, y0: 0, x1: side, y1: side }, 2 * side)!;
  }));
}

/** How alike two digits are, up to 1. */
function likeness(a: Glyph, b: Glyph): number {
  const mean = (values: Float32Array) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const [ma, mb] = [mean(a.ink), mean(b.ink)];
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.ink.length; i++) {
    const [da, db] = [a.ink[i]! - ma, b.ink[i]! - mb];
    ab += da * db;
    aa += da * da;
    bb += db * db;
  }
  return ab / Math.sqrt(aa * bb || 1) - Math.abs(a.width - b.width);
}

/** Where sites put the numbers, in squares from the left edge and from the top of each row: inside a corner, or beside the board. */
const PLACES: readonly Box[] = [
  { x0: 0, y0: 0, x1: 0.3, y1: 0.42 },
  { x0: 7.7, y0: 0, x1: 8, y1: 0.42 },
  { x0: -0.6, y0: 0.2, x1: -0.03, y1: 0.8 },
  { x0: 8.03, y0: 0.2, x1: 8.6, y1: 0.8 },
];
/** Fewer numbers than this could be anything. */
const FEWEST = 4;
/**
 * Of 257 boards people had posted, 185 came to this or more, all of them rightly. Marks that were no numbers came to 0.2 once.
 */
const SURE = 0.25;

/** The side at the bottom, or undefined where no numbers can be read. `digits` are 1 to 8 as a font draws them, in one or more fonts. */
export function sideByNumbers(image: GrayImage, { x0, y0, x1, y1 }: BoardCorners, digits: readonly (readonly Glyph[])[]): Side | undefined {
  const [wide, tall] = [(x1 - x0) / 8, (y1 - y0) / 8];
  let best = 0;
  for (const place of PLACES) {
    let [lead, read] = [0, 0];
    for (let row = 0; row < 8; row++) {
      const glyph = glyphIn(image, { x0: x0 + place.x0 * wide, x1: x0 + place.x1 * wide, y0: y0 + (row + place.y0) * tall, y1: y0 + (row + place.y1) * tall }, tall);
      if (!glyph) continue;
      const like = (digit: number) => Math.max(...digits.map((font) => likeness(glyph, font[digit - 1]!)));
      read++;
      lead += like(8 - row) - like(row + 1);
    }
    if (read >= FEWEST && Math.abs(lead / read) > Math.abs(best)) best = lead / read;
  }
  return Math.abs(best) < SURE ? undefined : best > 0 ? 'white' : 'black';
}
