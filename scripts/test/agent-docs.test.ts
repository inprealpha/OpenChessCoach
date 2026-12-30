import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter((path) => path && existsSync(join(root, path)));

// What agents read before they work, and the most words each may have. Over the limit? Say it in the
// code instead: a type, a lint, a test or a better name. Raise a limit only when none of them can.
const LIMITS: Record<string, number> = {
  'AGENTS.md': 850,
  'docs/design/interface-guidelines.md': 1850,
  '.claude/skills/verify/SKILL.md': 1300,
  '.claude/skills/verify/features.md': 1800,
  '.claude/skills/build-a-feature/SKILL.md': 900,
  '.claude/skills/real-coach-check/SKILL.md': 500,
  '.claude/skills/sandbox/SKILL.md': 900,
};

describe('what agents read', () => {
  it.each(Object.entries(LIMITS))('%s is short enough to read in one go (%i words)', (path, most) => {
    expect(read(path).split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(most);
  });

  it('is in one of these files', () => {
    const agents = tracked.filter((path) => /^(\.claude\/|docs\/(?!research\/|releases\/|releasing\.md)).*\.md$|(^|\/)AGENTS\.md$/.test(path));
    expect(agents.filter((path) => !(path in LIMITS)), 'A page of rules or decisions goes out of date and nothing fails. Put the rule in the code, and the reason beside it.').toEqual([]);
  });

  it('has no page of measurements that the code doesn’t name', () => {
    const code = tracked.filter((path) => /\.(ts|js|svelte)$/.test(path)).map(read).join('\n');
    const pages = readdirSync(join(root, 'docs/research'));
    expect(pages.length).toBeGreaterThan(10);
    expect(pages.filter((page) => !code.includes(page)), 'Name the page beside the number it is about, or delete it.').toEqual([]);
    expect([...code.matchAll(/docs\/research\/[\w-]+\.md/g)].map(([path]) => path).filter((path) => !existsSync(join(root, path)))).toEqual([]);
  });

  it('names journeys and files that exist', () => {
    const journeys = readdirSync(join(root, 'e2e/journeys')).map((file) => file.replace(/\.spec\.ts$/, ''));
    // A line of the feature map that says "Journeys:" names them in backticks, with or without their ending.
    const named = [...read('.claude/skills/verify/features.md').matchAll(/Journeys?: .*/g)]
      .flatMap(([line]) => [...line.matchAll(/`([\w.-]+)`/g)])
      .map(([, name]) => name!.replace(/\.spec\.ts$/, ''));
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((name) => !journeys.includes(name))).toEqual([]);

    const files = [...read('AGENTS.md').matchAll(/`((?:docs|scripts|packages|\.claude|\.github)\/[^`\s]*)`/g)].map(([, path]) => path!);
    expect(files.length).toBeGreaterThan(5);
    expect(files.filter((path) => !existsSync(join(root, path)))).toEqual([]);
  });
});
