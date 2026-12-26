import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const src = new URL('../src/', import.meta.url);

/** The styles of every file, without comments and the lines of app.css that give the tokens their values. */
const lines = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(svelte|css)$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(new URL(file, src), 'utf8');
    const style = (file.endsWith('.css') ? text : text.slice(text.lastIndexOf('<style>'))).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*\{[^}]*\}/g, '');
    return style.split('\n').map((line) => ({ file, line: line.trim() }));
  })
  .filter(({ line }) => !line.startsWith('--'));

/** Each screen once chose its own: 47 sizes of type and 45 weights on one phone. */
const RULES = [
  { what: 'a size of type: use a --type-… token, or one that follows the room (clamp, calc, cqw)', literal: /font-size:\s*[\d.]+(px|rem)|font:\s*\d+ [\d.]+(px|rem)/ },
  { what: 'a weight of type: use a --weight-… token (the mono font has only 500)', literal: /font-weight:\s*\d|font:\s*(?!500 )\d+ / },
  { what: 'a letter spacing: use a --space-… token', literal: /letter-spacing:\s*[-.\d]/ },
  { what: 'a rounded corner: use --round, --round-field or --round-chip', literal: /border-radius:[^;]*\b([3-9]|1[0-4])px|border-radius:[^;]*\d(rem|em)/ },
];

for (const { what, literal } of RULES) {
  it(`no screen writes out ${what}`, () => {
    expect(lines.filter(({ line }) => literal.test(line)).map(({ file, line }) => `${file}: ${line}`)).toEqual([]);
  });
}
