// Maia-3's weights: read out of the model file the desktop downloads, and packed for a phone. Stored
// in 8 bits a weight, with one scale for each column, they take 5 MB instead of 21 MB, and the
// opponent plays the same (docs/research/maia-in-the-browser.md).

export const LAYERS = 8;
export const WIDTH = 256;
export const HEADS = 8;
export const INNER = 512;

/** A weight's name here, its rows and columns (1 row for a bias or a scale). */
type Shape = readonly [name: string, rows: number, columns: number];

const layerShapes = (l: number): Shape[] => [
  [`${l}.query-key-value`, WIDTH, 3 * WIDTH],
  [`${l}.attention-out`, WIDTH, WIDTH],
  [`${l}.up`, WIDTH, INNER],
  [`${l}.up-bias`, 1, INNER],
  [`${l}.down`, INNER, WIDTH],
  [`${l}.down-bias`, 1, WIDTH],
  [`${l}.norm1`, 1, WIDTH],
  [`${l}.norm2`, 1, WIDTH],
  [`${l}.squeeze`, 64, WIDTH],
  [`${l}.squeeze-bias`, 1, 64],
  [`${l}.squeeze-norm`, 1, 64],
  [`${l}.squeeze-norm-bias`, 1, 64],
  [`${l}.spread`, INNER, 64],
  [`${l}.spread-bias`, 1, INNER],
  [`${l}.spread-norm`, 1, INNER],
  [`${l}.spread-norm-bias`, 1, INNER],
];

/** Every weight, in the order a packed file holds them. */
export const SHAPES: readonly Shape[] = [
  ['rating-high', 1, 128],
  ['rating-low', 1, 128],
  ['input', 352, WIDTH],
  ['input-bias', 1, WIDTH],
  ['square-pairs', 4096, 64],
  ...Array.from({ length: LAYERS }, (_, l) => layerShapes(l)).flat(),
  ['norm', 1, WIDTH],
  ['norm-bias', 1, WIDTH],
  ['from', WIDTH, WIDTH],
  ['to', WIDTH, WIDTH],
  ['promotion', WIDTH, 4],
];

export type Weights = ReadonlyMap<string, Float32Array>;

const MAGIC = 0x3341494d; // "MIA3"
const VERSION = 1;
/** Names what a device keeps: the model file the weights came from (its SHA-256) and how they are packed. */
export const PACKED_NAME = `maia3-5m-10ab0eee-${VERSION}`;
/** A bias or a scale is kept whole: there are few of them. */
const packs = (rows: number) => rows > 1;

/** A packed file's size in bytes. */
export const PACKED_BYTES = SHAPES.reduce((sum, [, rows, columns]) => sum + (packs(rows) ? 4 * columns + rows * columns : 4 * columns), 8);

/** The weights at 8 bits each: a header, then for each one its columns' scales and its rounded values. */
export function packWeights(weights: Weights): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(PACKED_BYTES);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, VERSION, true);
  let at = 8;
  const float = (x: number) => {
    view.setFloat32(at, x, true);
    at += 4;
  };
  for (const [name, rows, columns] of SHAPES) {
    const values = weights.get(name)!;
    if (!packs(rows)) {
      values.forEach(float);
      continue;
    }
    const scales = new Float32Array(columns);
    values.forEach((x, i) => (scales[i % columns] = Math.max(scales[i % columns]!, Math.abs(x) / 127)));
    scales.forEach(float);
    for (let i = 0; i < values.length; i++) view.setInt8(at++, scales[i % columns] ? Math.round(values[i]! / scales[i % columns]!) : 0);
  }
  return out;
}

/** The weights of a packed file. */
export function unpackWeights(file: ArrayBuffer): Weights {
  const view = new DataView(file);
  if (file.byteLength !== PACKED_BYTES || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== VERSION) throw new Error('That is not a packed Maia-3 file.');
  let at = 8;
  const floats = (n: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++, at += 4) out[i] = view.getFloat32(at, true);
    return out;
  };
  return new Map(
    SHAPES.map(([name, rows, columns]) => {
      const scales = floats(columns);
      if (!packs(rows)) return [name, scales];
      const rounded = new Int8Array(file, at, rows * columns);
      at += rounded.length;
      // Plain loops: Float32Array.from with a function took fifteen times as long, most of the start.
      const values = new Float32Array(rounded.length);
      for (let row = 0; row < values.length; row += columns) for (let i = 0; i < columns; i++) values[row + i] = rounded[row + i]! * scales[i]!;
      return [name, values];
    }),
  );
}

/** What the ONNX file calls each weight of a layer; the exporter numbers the others, in the order they are used. */
const NAMED: Record<string, string> = {
  'up-bias': 'linear1.bias',
  'down-bias': 'linear2.bias',
  norm1: 'norm1.weight',
  norm2: 'norm2.weight',
  squeeze: 'self_attn.sm2.weight',
  'squeeze-bias': 'self_attn.sm2.bias',
  'squeeze-norm': 'self_attn.ln1.weight',
  'squeeze-norm-bias': 'self_attn.ln1.bias',
  spread: 'self_attn.sm3.weight',
  'spread-bias': 'self_attn.sm3.bias',
  'spread-norm': 'self_attn.ln2.weight',
  'spread-norm-bias': 'self_attn.ln2.bias',
};

/** Reads the weights out of the ONNX file made by data-prep/maia3-onnx-export.py. */
export function weightsOfOnnx(file: Uint8Array): Weights {
  const found = floatsOfOnnx(file);
  const numbered = [...found.keys()].filter((name) => name.startsWith('onnx::MatMul_'));
  const names = new Map<string, string>([
    ['rating-low', 'inner.elo_embedding_low.weight'],
    ['rating-high', 'inner.elo_embedding_high.weight'],
    ['input-bias', 'inner.token_projection.bias'],
    ['square-pairs', 'inner.gab_shared_weight'],
    ['norm', 'inner.transformer.norm.weight'],
    ['norm-bias', 'inner.transformer.norm.bias'],
  ]);
  const inOrder = ['input', ...Array.from({ length: LAYERS }, (_, l) => ['query-key-value', 'attention-out', 'up', 'down'].map((n) => `${l}.${n}`)).flat(), 'from', 'to', 'promotion'];
  inOrder.forEach((name, i) => names.set(name, numbered[i] ?? ''));
  for (let l = 0; l < LAYERS; l++) for (const [ours, theirs] of Object.entries(NAMED)) names.set(`${l}.${ours}`, `inner.transformer.layers.${l}.${theirs}`);
  return new Map(
    SHAPES.map(([name, rows, columns]) => {
      const values = found.get(names.get(name)!);
      if (values?.length !== rows * columns) throw new Error(`The model file has no ${name}.`);
      return [name, values];
    }),
  );
}

/** The float32 tensors stored in an ONNX file (a protobuf: field 7 is the graph, its field 5 the tensors). */
function floatsOfOnnx(file: Uint8Array): Map<string, Float32Array> {
  const out = new Map<string, Float32Array>();
  for (const [graphField, graph] of fields(file)) {
    if (graphField !== 7 || typeof graph === 'number') continue;
    for (const [field, tensor] of fields(graph)) {
      if (field !== 5 || typeof tensor === 'number') continue;
      let name = '';
      let raw: Uint8Array | undefined;
      let float = false;
      for (const [f, value] of fields(tensor)) {
        if (f === 2) float = value === 1;
        else if (f === 8 && typeof value !== 'number') name = new TextDecoder().decode(value);
        else if (f === 9 && typeof value !== 'number') raw = value;
      }
      // Copied: a tensor can start anywhere in the file, and a Float32Array only at a multiple of 4.
      if (float && raw) out.set(name, new Float32Array(new Uint8Array(raw).buffer));
    }
  }
  return out;
}

/** The fields of a protobuf message: numbers as they are, everything with a length as its bytes. */
function* fields(message: Uint8Array): Generator<[field: number, value: number | Uint8Array]> {
  let at = 0;
  const varint = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = message[at++]!;
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  while (at < message.length) {
    const key = varint();
    const wire = key & 7;
    if (wire === 0) yield [key >>> 3, varint()];
    else {
      const length = wire === 2 ? varint() : wire === 1 ? 8 : 4;
      yield [key >>> 3, message.subarray(at, (at += length))];
    }
  }
}
