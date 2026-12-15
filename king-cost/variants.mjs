// These edits are applied only to the disposable archive. Keep every rule test
// and the explicit-cursor path. "stay" is the only question with a new fallback.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export function prepare() {
  const path = 'packages/web/src/reasoning/positions.ts';
  const source = readFileSync(path, 'utf8');
  const files = [path];
  function edit(s, oldText, newText) {
    assert.equal(s.split(oldText).length, 2, oldText);
    return s.replace(oldText, newText);
  }
  for (const mode of ['full', 'screen']) {
    for (const min of [1, 2]) {
      const predicate = `
  function preferred(fen: string) {
    const side = turnOf(fen);
    const king = piecesOf(fen).find(p => p.color === side && p.role === 'king')!;
    const replies = legalMoves(fen);
    return ${min === 2 ? 'replies.length >= 2 && ' : ''}replies.some(u => u.slice(0, 2) === king.square);
  }
`;
      let s = edit(source, '  const current = at(cursor);', predicate + '  const current = at(cursor);');
      if (mode === 'full') {
        // Stop at the first eligible match satisfying the policy. Save the
        // earliest eligible match, complete with its choice and continuation.
        s = edit(s, '  if (current) return current;', `  if (current) return current;
  let fallback: Match | undefined;`);
        s = edit(s, '    if (first) return first;\n  }', `    if (!first) continue;
    fallback ??= first;
    if (question !== 'stay' || preferred(first.initial.fen)) return first;
  }
  return fallback;`);
      } else {
        // Screen legal replies only after the original whole-line validation,
        // side, status and SAN checks. The original selector still accepts the
        // preferred position, and runs unmodified if nobody qualifies.
        s = edit(s, 'function at(ply: number)', 'function at(ply: number, screen = false)');
        s = edit(s, '    const prompts = promptsFor(line, ply, move, reply, question);',
          `    if (screen && !preferred(move.fenAfter)) return;
    const prompts = promptsFor(line, ply, move, reply, question);`);
        s = edit(s, '  if (current) return current;', `  if (current) return current;
  if (question === 'stay') {
    for (let ply = 1; ply <= line.length; ply++) {
      if (ply === cursor) continue;
      const candidate = at(ply, true);
      if (candidate) return candidate;
    }
  }`);
      }
      const id = mode + min;
      const file = path.replace('positions.ts', id + '.ts');
      writeFileSync(file, s);
      files.push(file);
      for (const test of ['game-question', 'reasoning-positions']) {
        const testPath = 'packages/web/test/' + test + '.test.ts';
        const text = edit(readFileSync(testPath, 'utf8'), '/reasoning/positions.ts', '/reasoning/' + id + '.ts');
        writeFileSync(testPath.replace('.test.ts', '-' + id + '.test.ts'), text);
      }
    }
  }
  const imports = files.map((file, i) => `import {matchInGame as f${i}} from './${file}';`).join('\n');
  writeFileSync('matches.mjs', imports + '\nexport default [f0,f1,f2,f3,f4];\n');
  return files;
}
