// Compiles src/maia/multiply.wat into src/maia/multiply.ts: `node packages/shared/scripts/build-multiply.ts`.
// packages/shared/test/maia.test.ts fails when the two don't match.
import { readFileSync, writeFileSync } from 'node:fs';
import wabt from 'wabt';

export async function compileMultiply(): Promise<string> {
  const { parseWat } = await wabt();
  const file = new URL('../src/maia/multiply.wat', import.meta.url);
  const module = parseWat('multiply.wat', readFileSync(file, 'utf8'), { simd: true });
  module.validate();
  return Buffer.from(module.toBinary({}).buffer).toString('base64');
}

if (import.meta.main) {
  const text = `// Built from multiply.wat by \`node packages/shared/scripts/build-multiply.ts\`. Do not edit.\nexport const MULTIPLY_WASM =\n  '${await compileMultiply()}';\n`;
  writeFileSync(new URL('../src/maia/multiply.ts', import.meta.url), text);
}
