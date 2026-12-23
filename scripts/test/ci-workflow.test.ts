// CI's "Player journeys" check is split over several machines, and skipped for a PR that can't change
// them. Neither may ever turn a journey that failed or didn't run into a green check.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { journeysNeeded } from '../journeys-needed.ts';

const root = new URL('../../', import.meta.url);
const ci = readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8');

describe('whether a PR needs the Player journeys', () => {
  it('skips them only when no changed file can reach the app or a journey', () => {
    expect(journeysNeeded(['docs/adr/0015-ai-reviews-are-advice-on-request.md', 'AGENTS.md', '.claude/skills/verify/SKILL.md', '.github/workflows/verdict.yml', 'scripts/verdict.ts', 'scripts/test/verdict.test.ts'])).toBe(false);
    for (const file of ['packages/web/src/App.svelte', 'packages/shared/test/golden.ts', 'data/lessons/index.json', 'e2e/journeys/board.spec.ts', 'playwright.config.ts', 'package-lock.json', 'packages/backend/README.md', 'site/index.html', 'something-new.txt', '.github/workflows/ci.yml', 'scripts/test/build-web.ts', 'scripts/journeys-needed.ts']) {
      expect(journeysNeeded(['README.md', file]), file).toBe(true);
    }
  });

  it('runs them when the changed files can\'t be read', () => {
    expect(journeysNeeded([])).toBe(true);
  });

  it('knows every script and document a journey or its setup imports', () => {
    const journeys = readdirSync(new URL('e2e/', root), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => `e2e/${f}`);
    expect(journeys.length).toBeGreaterThan(20);
    for (const file of [...journeys, 'playwright.config.ts']) {
      for (const [, path] of readFileSync(new URL(file, root), 'utf8').matchAll(/['"](?:\.{1,2}\/)+((?:docs|scripts|\.claude|\.github)\/[^'"]+)['"]/g)) {
        expect(journeysNeeded([path ?? '']), `${file} reads ${path}`).toBe(true);
      }
    }
  });
});

describe('the required "Player journeys" check', () => {
  const job = ci.slice(ci.indexOf('\n  journeys:'));
  const script = (/run: \|\n([\s\S]+)$/.exec(job)?.[1] ?? '').replace(/^ {10}/gm, '');
  const outcome = (plan: string, needed: string, shards: string, browsers = shards) =>
    spawnSync('bash', ['-e', '-c', script], { env: { PATH: process.env.PATH, PLAN: plan, NEEDED: needed, SHARDS: shards, BROWSERS: browsers } }).status;

  it('always reports, so a cancelled or failed part never leaves it skipped, which GitHub counts as green', () => {
    expect(job).toMatch(/name: Player journeys\n/);
    expect(job).toMatch(/if: \$\{\{ always\(\) &&/);
  });

  it('passes only when every part passed, or the PR needed none', () => {
    expect(outcome('success', 'yes', 'success')).toBe(0);
    expect(outcome('success', 'no', 'skipped')).toBe(0);
    for (const [plan, needed, shards] of [['success', 'yes', 'failure'], ['success', 'yes', 'cancelled'], ['success', 'yes', 'skipped'], ['success', '', 'skipped'], ['failure', '', 'skipped'], ['cancelled', 'no', 'skipped'], ['success', 'no', 'failure']] as const) {
      expect(outcome(plan, needed, shards), `${plan}/${needed}/${shards}`).toBe(1);
    }
    for (const browsers of ['failure', 'cancelled', 'skipped']) expect(outcome('success', 'yes', 'success', browsers), browsers).toBe(1);
  });
});
