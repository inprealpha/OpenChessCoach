import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

// What agents read before they work, and the most words each may have. Over the limit? Say it shorter,
// or take out what a test or the code already tells. Raise a limit only when neither works.
const LIMITS = {
  'AGENTS.md': 1100,
  'docs/agents/rules.md': 2000,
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

  it('names tests and pages that exist', () => {
    const tests = ['packages/shared/test', 'packages/backend/test', 'packages/web/test', 'scripts/test', 'e2e/journeys']
      .flatMap((dir) => readdirSync(join(root, dir)))
      .map((file) => file.replace(/\.(test|spec)\.ts$/, ''));
    // A line that starts with "Tests:" or "Journeys:" names them in backticks, with or without their ending.
    const named = [...`${read('docs/agents/rules.md')}\n${read('.claude/skills/verify/features.md')}`.matchAll(/(?:Tests|Journeys?): .*/g)]
      .flatMap(([line]) => [...line.matchAll(/`([\w.-]+)`/g)])
      .map(([, name]) => name!.replace(/\.(test|spec)\.ts$/, ''));
    expect(named.length).toBeGreaterThan(80);
    expect(named.filter((name) => !tests.includes(name))).toEqual([]);

    const pages = [...read('docs/agents/rules.md').matchAll(/`((?:docs|scripts|packages|\.claude|\.github)\/[^`]*)`/g)].map(([, path]) => path!);
    expect(pages.filter((path) => !existsSync(join(root, path)))).toEqual([]);
  });
});
