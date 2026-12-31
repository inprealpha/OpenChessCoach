// The small network of @scoriiu/fenshot, which says what stands on each square of a board. Written out
// here because the runtime the package asks for is 12 MB, for three convolutions and two layers after them.

import { MULTIPLY_WASM } from '@chess-coach/shared/maia/multiply';

/** How sure the network is of each of 13 answers for each of the 64 squares, square after square. */
type Chances = Float32Array;

const SIDE = 32;
const SQUARES = 64;
const ANSWERS = 13;

/** The numbers kept in an ONNX file, by name: only what this one model uses of the format. */
export function readOnnx(file: ArrayBuffer): Map<string, Float32Array> {
  const bytes = new Uint8Array(file);
  const text = new TextDecoder();
  const weights = new Map<string, Float32Array>();
  /** Goes through the fields of the message between `at` and `end`. */
  const fields = (at: number, end: number, each: (field: number, from: number, to: number) => void): void => {
    const number = (): number => {
      let value = 0;
      for (let scale = 1; ; scale *= 128) {
        const byte = bytes[at++]!;
        value += (byte & 127) * scale;
        if (byte < 128) return value;
      }
    };
    while (at < end) {
      const key = number();
      const kind = key & 7;
      if (kind === 0) number();
      else {
        const length = kind === 2 ? number() : kind === 1 ? 8 : 4;
        each(key >>> 3, at, at + length);
        at += length;
      }
    }
  };
  const [GRAPH, TENSOR, NAME, NUMBERS] = [7, 5, 8, 9];
  fields(0, bytes.length, (field, from, to) => {
    if (field !== GRAPH) return;
    fields(from, to, (inGraph, tensor, tensorEnd) => {
      if (inGraph !== TENSOR) return;
      let name = '';
      let numbers: Float32Array | undefined;
      fields(tensor, tensorEnd, (inTensor, a, b) => {
        if (inTensor === NAME) name = text.decode(bytes.subarray(a, b));
        else if (inTensor === NUMBERS && (b - a) % 4 === 0) numbers = new Float32Array(file.slice(a, b));
      });
      if (numbers) weights.set(name, numbers);
    });
  });
  return weights;
}

/** Numbers in the memory of the routine that multiplies. */
interface Block {
  at: number;
  data: Float32Array;
}
interface Layer {
  /** What goes in for one answer, and how many answers come out. */
  inputs: number;
  outputs: number;
  weight: Block;
  bias: Float32Array;
}

/** The columns that `multiply` reads together. */
const STRIP = 8;

/** The network's sums, done by the routine that Maia-3 runs on too: 4 rows and 8 columns at a time. */
class Sums {
  private readonly memory = new WebAssembly.Memory({ initial: 40 });
  private readonly multiply: (out: number, rows: number, weight: number, n: number, inputs: number, outputs: number) => void;
  private free = 0;

  constructor() {
    const code = Uint8Array.from(atob(MULTIPLY_WASM), (c) => c.charCodeAt(0));
    this.multiply = new WebAssembly.Instance(new WebAssembly.Module(code), { maia: { memory: this.memory } }).exports.multiply as typeof this.multiply;
  }

  block(length: number): Block {
    const at = this.free;
    this.free += length * 4;
    return { at, data: new Float32Array(this.memory.buffer, at, length) };
  }

  layer(weight: Float32Array, bias: Float32Array): Layer {
    const [outputs, inputs] = [bias.length, weight.length / bias.length];
    const strips = this.block(Math.ceil(outputs / STRIP) * STRIP * inputs);
    for (let o = 0; o < outputs; o++) {
      for (let i = 0; i < inputs; i++) strips.data[(o - (o % STRIP)) * inputs + i * STRIP + (o % STRIP)] = weight[o * inputs + i]!;
    }
    return { inputs, outputs, weight: strips, bias };
  }

  /** Every row of `rows` through the layer, and ReLU: into `out`, a row for each. */
  run({ inputs, outputs, weight, bias }: Layer, rows: Block, n: number, out: Block): void {
    this.multiply(out.at, rows.at, weight.at, n, inputs, outputs);
    for (let row = 0; row < n; row++) {
      for (let o = 0, at = row * outputs; o < outputs; o++, at++) out.data[at] = Math.max(0, out.data[at]! + bias[o]!);
    }
  }
}

/** Each pixel's 3 × 3 neighbours in every channel, a row for each pixel; outside the picture is 0. `image` has a row of channels for each pixel. */
function neighbours(image: Float32Array, side: number, channels: number, rows: Float32Array): void {
  let at = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      for (let c = 0; c < channels; c++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [ny, nx] = [y + dy, x + dx];
            rows[at++] = ny < 0 || ny >= side || nx < 0 || nx >= side ? 0 : image[(ny * side + nx) * channels + c]!;
          }
        }
      }
    }
  }
}

/** The largest of each 2 × 2 pixels. */
function halved(image: Float32Array, side: number, channels: number): Float32Array {
  const half = side / 2;
  const out = new Float32Array(half * half * channels);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const at = (y * side + x) * 2 * channels;
      for (let c = 0; c < channels; c++) {
        const [a, b] = [at + c, at + side * channels + c];
        out[(y * half + x) * channels + c] = Math.max(image[a]!, image[a + channels]!, image[b]!, image[b + channels]!);
      }
    }
  }
  return out;
}

function softmax(scores: Float32Array): Float32Array {
  const top = Math.max(...scores);
  const shares = scores.map((s) => Math.exp(s - top));
  const sum = shares.reduce((a, b) => a + b);
  return shares.map((s) => s / sum);
}

/** `tiles`: 32 × 32 grey numbers for each square, as fenshot's `extractTiles` gives them. Throws where WebAssembly has no SIMD (Safari before 16.4). */
export function tileNetwork(file: ArrayBuffer): (tiles: Float32Array) => Chances {
  const weights = readOnnx(file);
  const sums = new Sums();
  const layer = (name: string): Layer => {
    const [weight, bias] = [weights.get(`net.${name}.weight`), weights.get(`net.${name}.bias`)];
    if (!weight || !bias) throw new Error(`The model has no ${name}.`);
    return sums.layer(weight, bias);
  };
  const convolutions = [layer('conv1'), layer('conv2'), layer('conv3')];
  const inner = layer('fc1');
  const last = weights.get('net.fc2.weight')!;
  const lastBias = weights.get('net.fc2.bias')!;
  // The second convolution takes the most room: 16 × 16 pixels, each with 9 neighbours in 32 channels.
  const rows = sums.block(16 * 16 * 9 * 32);
  const out = sums.block(SIDE * SIDE * 32);
  const seen = sums.block(SQUARES * inner.inputs);
  const thought = sums.block(SQUARES * inner.outputs);

  return (tiles) => {
    const size = SIDE * SIDE;
    for (let square = 0; square < SQUARES; square++) {
      let image: Float32Array = tiles.subarray(square * size, (square + 1) * size);
      let side = SIDE;
      for (const convolution of convolutions) {
        neighbours(image, side, convolution.inputs / 9, rows.data);
        sums.run(convolution, rows, side * side, out);
        image = halved(out.data, side, convolution.outputs);
        side /= 2;
      }
      // The next layer was trained on whole channels, one after another.
      const channels = image.length / (side * side);
      image.forEach((x, i) => (seen.data[square * image.length + (i % channels) * side * side + Math.floor(i / channels)] = x));
    }
    sums.run(inner, seen, SQUARES, thought);
    const chances = new Float32Array(SQUARES * ANSWERS);
    for (let square = 0; square < SQUARES; square++) {
      const row = thought.data.subarray(square * inner.outputs, (square + 1) * inner.outputs);
      chances.set(softmax(lastBias.map((b, answer) => row.reduce((sum, x, i) => sum + x * last[answer * row.length + i]!, b))), square * ANSWERS);
    }
    return chances;
  };
}
