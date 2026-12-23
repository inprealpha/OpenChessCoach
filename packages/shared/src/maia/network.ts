// Maia-3's network, written for this one model (5 million weights) so a phone can run it: 5 MB to
// download and about 30 MB of memory, where a general runtime takes 9 MB and about 200 MB. It gives
// the same chances as the original (packages/shared/test/maia.test.ts).
//
// The network looks at the 64 squares together. Each square starts as its pieces over the last 8
// positions and both ratings; 8 rounds then let every square take in what matters to it from the
// others (attention, with a bias for each pair of squares that depends on the position). At the end
// each move's score is how well its "from" square matches its "to" square.
import { MULTIPLY_WASM } from './multiply.ts';
import { HEADS, INNER, LAYERS, SHAPES, WIDTH, type Weights } from './weights.ts';

const SQUARES = 64;
/** What is known about a square: 12 pieces in each of 8 positions. */
export const PLANES = 96;
const RATING = 128;
const HEAD = WIDTH / HEADS;
const SQUEEZED = 64;
/** The columns of `b` that `multiply` reads together. */
const STRIP = 8;

// Node and every browser have it, but the types this package is checked with don't.
declare const WebAssembly: {
  validate(code: Uint8Array): boolean;
  Memory: new (size: { initial: number }) => { buffer: ArrayBuffer };
  Module: new (code: Uint8Array) => object;
  Instance: new (module: object, imports: object) => { exports: Record<string, unknown> };
};

type Multiply = (dst: number, a: number, b: number, n: number, k: number, m: number) => void;

/** A block of numbers inside the WebAssembly memory. */
interface Block {
  at: number;
  data: Float32Array;
}

/** GELU, x × the normal distribution up to x, from a table: exact to about 1e-6. */
const GELU_END = 8;
const GELU_STEPS = 512;
const GELU = (() => {
  const steps = 2 * GELU_END * GELU_STEPS;
  const table = new Float32Array(steps + 2);
  const density = (x: number) => Math.exp(-(x * x) / 2) / Math.sqrt(2 * Math.PI);
  // The distribution is summed up from its density by Simpson's rule.
  let below = 0;
  for (let i = 0; i <= steps + 1; i++) {
    const x = i / GELU_STEPS - GELU_END;
    table[i] = x * below;
    below += (density(x) + 4 * density(x + 0.5 / GELU_STEPS) + density(x + 1 / GELU_STEPS)) / (6 * GELU_STEPS);
  }
  return table;
})();

function gelu(data: Float32Array): void {
  for (let i = 0; i < data.length; i++) {
    const x = data[i]!;
    if (x >= GELU_END) continue;
    if (x <= -GELU_END) {
      data[i] = 0;
      continue;
    }
    const at = (x + GELU_END) * GELU_STEPS;
    const step = at | 0;
    const low = GELU[step]!;
    data[i] = low + (at - step) * (GELU[step + 1]! - low);
  }
}

function layerNorm(data: Float32Array, scale: Float32Array, bias: Float32Array): void {
  const n = scale.length;
  for (let row = 0; row < data.length; row += n) {
    let mean = 0;
    for (let i = 0; i < n; i++) mean += data[row + i]!;
    mean /= n;
    let spread = 0;
    for (let i = 0; i < n; i++) spread += (data[row + i]! - mean) ** 2;
    const by = 1 / Math.sqrt(spread / n + 1e-5);
    for (let i = 0; i < n; i++) data[row + i] = (data[row + i]! - mean) * by * scale[i]! + bias[i]!;
  }
}

/** Adds `more` to `data`, then scales each square to a mean square of 1, times `scale`. */
function addAndNorm(data: Float32Array, more: Float32Array, scale: Float32Array): void {
  for (let row = 0; row < data.length; row += WIDTH) {
    let sum = 0;
    for (let i = row; i < row + WIDTH; i++) {
      const x = data[i]! + more[i]!;
      data[i] = x;
      sum += x * x;
    }
    const by = 1 / Math.sqrt(sum / WIDTH + 1.1920929e-7);
    for (let i = 0; i < WIDTH; i++) data[row + i] = data[row + i]! * by * scale[i]!;
  }
}

function addBias(data: Float32Array, bias: Float32Array): void {
  for (let row = 0; row < data.length; row += bias.length) for (let i = 0; i < bias.length; i++) data[row + i] = data[row + i]! + bias[i]!;
}

/** Turns each row of 64 scores into shares that add up to 1. */
function softmax(data: Float32Array): void {
  for (let row = 0; row < data.length; row += SQUARES) {
    let top = -Infinity;
    for (let i = row; i < row + SQUARES; i++) if (data[i]! > top) top = data[i]!;
    let sum = 0;
    for (let i = row; i < row + SQUARES; i++) sum += data[i] = Math.exp(data[i]! - top);
    for (let i = row; i < row + SQUARES; i++) data[i] = data[i]! / sum;
  }
}

/** rows × columns times a vector, for the two small steps that have one row. */
function apply(matrix: Float32Array, vector: Float32Array, bias: Float32Array): Float32Array {
  return bias.map((b, row) => {
    let sum = b;
    for (let i = 0, at = row * vector.length; i < vector.length; i++) sum += matrix[at + i]! * vector[i]!;
    return sum;
  });
}

const wasm = () => Uint8Array.from(atob(MULTIPLY_WASM), (c) => c.charCodeAt(0));

/** Whether this browser can run the network: it needs WebAssembly's SIMD (Safari 16.4, Chrome 91). */
export const canRunMaia = (): boolean => typeof WebAssembly !== 'undefined' && WebAssembly.validate(wasm());

export class MaiaNetwork {
  private readonly multiply: Multiply;
  private readonly memory: { buffer: ArrayBuffer };
  private free = 0;
  /** Matrices `multiply` uses are laid out in strips inside its memory; the rest stay as they came. */
  private readonly strips = new Map<string, Block>();
  private readonly plain = new Map<string, Float32Array>();
  // Working space.
  private readonly squares: Block;
  private readonly wide: Block;
  private readonly inner: Block;
  private readonly more: Block;
  private readonly heads: Block;
  private readonly pairs: Block;
  private readonly queries: Block;
  private readonly keys: Block;
  private readonly values: Block;
  private readonly scores: Block;
  private readonly mixed: Block;

  /** Throws where `canRunMaia` is false. */
  constructor(weights: Weights) {
    const striped = SHAPES.filter(([name]) => usesMultiply(name));
    const numbers = striped.reduce((sum, [, rows, columns]) => sum + rows * columns, 0) + SQUARES * (WIDTH * 8 + INNER + 8 * SQUARES + SQUARES) + 4096 * HEADS;
    this.memory = new WebAssembly.Memory({ initial: Math.ceil((numbers * 4 + 4096) / 65_536) });
    this.multiply = new WebAssembly.Instance(new WebAssembly.Module(wasm()), { maia: { memory: this.memory } }).exports.multiply as Multiply;
    for (const [name, rows, columns] of SHAPES) {
      const values = weights.get(name)!;
      if (!usesMultiply(name)) this.plain.set(name, values);
      // The pairs are used the other way round: 8 heads of 64 numbers, against each of 4,096 pairs.
      else if (name === 'square-pairs') this.strips.set(name, this.striped(columns, rows, (row, column) => values[column * columns + row]!));
      else this.strips.set(name, this.striped(rows, columns, (row, column) => values[row * columns + column]!));
    }
    this.squares = this.block(SQUARES * WIDTH);
    this.more = this.block(SQUARES * WIDTH);
    this.wide = this.block(SQUARES * 3 * WIDTH);
    this.inner = this.block(SQUARES * INNER);
    this.heads = this.block(HEADS * SQUEEZED);
    this.pairs = this.block(HEADS * SQUARES * SQUARES);
    this.queries = this.block(SQUARES * HEAD);
    this.keys = this.block(SQUARES * HEAD);
    this.values = this.block(SQUARES * HEAD);
    this.scores = this.block(SQUARES * SQUARES);
    this.mixed = this.block(SQUARES * HEAD);
  }

  private block(length: number): Block {
    const at = this.free;
    this.free += (length * 4 + 15) & ~15;
    return { at, data: new Float32Array(this.memory.buffer, at, length) };
  }

  private striped(rows: number, columns: number, value: (row: number, column: number) => number): Block {
    const block = this.block(rows * columns);
    let at = 0;
    for (let strip = 0; strip < columns; strip += STRIP) for (let row = 0; row < rows; row++) for (let c = 0; c < STRIP; c++) block.data[at++] = value(row, strip + c);
    return block;
  }

  /**
   * How likely each move is, as a score: `planes` are the pieces on each square (`maiaPlanes`), and
   * `moves` the numbers of the moves asked about (`maiaMoveIndex`).
   */
  run(planes: Uint8Array, rating: number, opponentRating: number, moves: readonly number[]): number[] {
    this.start(planes, rating, opponentRating);
    for (let layer = 0; layer < LAYERS; layer++) {
      this.attend(layer);
      addAndNorm(this.squares.data, this.more.data, this.plain.get(`${layer}.norm1`)!);
      this.times(this.inner, this.squares, `${layer}.up`, WIDTH, INNER);
      addBias(this.inner.data, this.plain.get(`${layer}.up-bias`)!);
      gelu(this.inner.data);
      this.times(this.more, this.inner, `${layer}.down`, INNER, WIDTH);
      addBias(this.more.data, this.plain.get(`${layer}.down-bias`)!);
      addAndNorm(this.squares.data, this.more.data, this.plain.get(`${layer}.norm2`)!);
    }
    return this.scoreMoves(moves);
  }

  private times(dst: Block, a: Block, matrix: string, k: number, m: number): void {
    this.multiply(dst.at, a.at, this.strips.get(matrix)!.at, SQUARES, k, m);
  }

  /** Each square's pieces and both ratings, as its first 256 numbers. */
  private start(planes: Uint8Array, rating: number, opponentRating: number): void {
    const input = this.plain.get('input')!;
    const both = this.plain.get('input-bias')!.slice();
    [rating, opponentRating].forEach((r, side) => {
      const share = Math.min(5000, Math.max(0, r)) / 5000;
      const low = this.plain.get('rating-low')!;
      const high = this.plain.get('rating-high')!;
      for (let i = 0; i < RATING; i++) {
        const x = share * low[i]! + (1 - share) * high[i]!;
        const row = (PLANES + side * RATING + i) * WIDTH;
        for (let j = 0; j < WIDTH; j++) both[j] = both[j]! + x * input[row + j]!;
      }
    });
    const out = this.squares.data;
    for (let square = 0; square < SQUARES; square++) {
      out.set(both, square * WIDTH);
      for (let plane = 0; plane < PLANES; plane++) {
        if (!planes[square * PLANES + plane]) continue;
        for (let j = 0; j < WIDTH; j++) out[square * WIDTH + j] = out[square * WIDTH + j]! + input[plane * WIDTH + j]!;
      }
    }
  }

  /** What each square takes in from the others, into `more`. */
  private attend(layer: number): void {
    const weight = (name: string) => this.plain.get(`${layer}.${name}`)!;
    // The whole position in 64 numbers, spread out again into 64 for each head: what each pair of squares gets extra.
    const mean = new Float32Array(WIDTH);
    this.squares.data.forEach((x, i) => (mean[i % WIDTH] = mean[i % WIDTH]! + x / SQUARES));
    const squeezed = apply(weight('squeeze'), mean, weight('squeeze-bias'));
    gelu(squeezed);
    layerNorm(squeezed, weight('squeeze-norm'), weight('squeeze-norm-bias'));
    const spread = apply(weight('spread'), squeezed, weight('spread-bias'));
    gelu(spread);
    layerNorm(spread, weight('spread-norm'), weight('spread-norm-bias'));
    this.heads.data.set(spread);
    this.multiply(this.pairs.at, this.heads.at, this.strips.get('square-pairs')!.at, HEADS, SQUEEZED, SQUARES * SQUARES);

    this.times(this.wide, this.squares, `${layer}.query-key-value`, WIDTH, 3 * WIDTH);
    const wide = this.wide.data;
    const scale = 1 / Math.sqrt(HEAD);
    for (let head = 0; head < HEADS; head++) {
      const first = head * HEAD;
      for (let square = 0; square < SQUARES; square++) {
        const row = square * 3 * WIDTH + first;
        const strip = square - (square % STRIP);
        for (let i = 0; i < HEAD; i++) {
          this.queries.data[square * HEAD + i] = wide[row + i]! * scale;
          this.keys.data[strip * HEAD + i * STRIP + (square % STRIP)] = wide[row + WIDTH + i]!;
          this.values.data[(i - (i % STRIP)) * SQUARES + square * STRIP + (i % STRIP)] = wide[row + 2 * WIDTH + i]!;
        }
      }
      this.multiply(this.scores.at, this.queries.at, this.keys.at, SQUARES, HEAD, SQUARES);
      const scores = this.scores.data;
      const pairs = head * SQUARES * SQUARES;
      for (let i = 0; i < scores.length; i++) scores[i] = scores[i]! + this.pairs.data[pairs + i]!;
      softmax(scores);
      this.multiply(this.mixed.at, this.scores.at, this.values.at, SQUARES, SQUARES, HEAD);
      for (let square = 0; square < SQUARES; square++) for (let i = 0; i < HEAD; i++) this.inner.data[square * WIDTH + first + i] = this.mixed.data[square * HEAD + i]!;
    }
    this.times(this.more, this.inner, `${layer}.attention-out`, WIDTH, WIDTH);
  }

  private scoreMoves(moves: readonly number[]): number[] {
    layerNorm(this.squares.data, this.plain.get('norm')!, this.plain.get('norm-bias')!);
    this.times(this.more, this.squares, 'to', WIDTH, WIDTH);
    const to = this.more.data;
    this.times(this.inner, this.squares, 'from', WIDTH, WIDTH);
    const from = this.inner.data;
    const match = (a: number, b: number) => {
      let sum = 0;
      for (let i = 0; i < WIDTH; i++) sum += from[a * WIDTH + i]! * to[b * WIDTH + i]!;
      return sum / 16;
    };
    const promotion = this.plain.get('promotion')!;
    return moves.map((move) => {
      if (move < 4096) return match(move >> 6, move & 63);
      // A promotion: the pawn's move from the 7th rank to the 8th, plus how well its square suits the piece.
      const [fromFile, toFile, piece] = [(move - 4096) >> 5, ((move - 4096) >> 2) & 7, move & 3];
      let extra = 0;
      for (let i = 0; i < WIDTH; i++) extra += to[(56 + toFile) * WIDTH + i]! * promotion[i * 4 + piece]!;
      return match(48 + fromFile, 56 + toFile) + 16 * extra;
    });
  }
}

/** The matrices used on all 64 squares at once. */
function usesMultiply(name: string): boolean {
  return name === 'square-pairs' || name === 'from' || name === 'to' || /\.(query-key-value|attention-out|up|down)$/.test(name);
}
