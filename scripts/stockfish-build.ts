// Hash the actual worker assets and their UCI driver at build time. A release
// of the same Engine with different search options must miss old readings too.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export const stockfishFiles = [
  'stockfish-18-lite-single.js', 'stockfish-18-lite-single.wasm', 'stockfish-18-lite.js', 'stockfish-18-lite.wasm',
];

export function stockfishBuild(from: string | URL) {
  const require = createRequire(from);
  const bin = join(dirname(require.resolve('stockfish/package.json')), 'bin');
  const hash = createHash('sha256');
  function add(name: string, bytes: Buffer) {
    hash.update(name + ' ' + bytes.length + '\n').update(bytes);
  }
  for (const file of stockfishFiles) add('node_modules/stockfish/bin/' + file, readFileSync(join(bin, file)));
  for (const name of ['engine', 'uci-engine']) {
    const source = readFileSync(require.resolve('@chess-coach/shared/' + name), 'utf8');
    add('packages/shared/src/' + name + '.ts', Buffer.from(source.replaceAll('\r\n', '\n')));
  }
  return { bin, digest: hash.digest('hex') };
}
