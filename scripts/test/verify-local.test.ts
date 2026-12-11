import { describe, expect, it } from 'vitest';
import {
  ALL_STEPS,
  type CommandResult,
  formatMarkdownReport,
  needsShell,
  parseArgs,
  runLocalVerification,
  selectedSteps,
  USAGE,
} from '../verify-local.ts';

function ok(stdout = ''): CommandResult {
  return { stdout, stderr: '', exitCode: 0 };
}

function fail(stderr = 'boom', exitCode = 1): CommandResult {
  return { stdout: '', stderr, exitCode };
}

function makeFakeDeps(overrides: {
  exec?: (cmd: string, args: readonly string[]) => CommandResult;
  files?: Record<string, string>;
} = {}) {
  const calls: { cmd: string; args: string[] }[] = [];
  const written: Record<string, string> = {};
  const dirs: string[] = [];
  let t = 1000;
  const files = overrides.files ?? {};
  return {
    calls,
    written,
    dirs,
    deps: {
      exec: (cmd: string, args: readonly string[]): CommandResult => {
        calls.push({ cmd, args: [...args] });
        if (overrides.exec) return overrides.exec(cmd, args);
        if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD') return ok('a'.repeat(40));
        if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === '--abbrev-ref') return ok('devin/local-verify');
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (args[0] === 'packages/backend/src/verify/launch.ts') {
          return ok(JSON.stringify({ ok: true, runId: 'run-test-1' }));
        }
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'doctor') {
          return ok(JSON.stringify({ healthy: true, checks: [{ name: 'alive', ok: true }, { name: 'pairing', ok: true }] }));
        }
        return ok();
      },
      readFile: (path: string) => {
        const key = Object.keys(files).find((k) => path === k || path.endsWith(`/${k}`));
        if (key === undefined) throw new Error(`Missing test file: ${path}`);
        return files[key]!;
      },
      writeFile: (path: string, content: string) => {
        written[path] = content;
      },
      mkdir: (path: string) => {
        dirs.push(path);
      },
      now: () => {
        t += 50;
        return t;
      },
      log: () => {},
    },
  };
}

describe('parseArgs', () => {
  it('parses all flags and deduplicates --only steps', () => {
    const opts = parseArgs([
      '--only', 'typecheck,lint,typecheck',
      '--skip-journeys',
      '--changed-since', 'origin/main',
      '--deep-lessons',
      '--pr-body', 'pr.md',
      '--json',
      '--out', '/tmp/out',
    ]);
    expect(opts).toEqual({
      only: ['typecheck', 'lint'],
      skipJourneys: true,
      changedSince: 'origin/main',
      deepLessons: true,
      prBodyPath: 'pr.md',
      json: true,
      outDir: '/tmp/out',
    });
    expect(selectedSteps(opts)).toEqual(['typecheck', 'lint']);
  });

  it('rejects unknown steps, unknown flags, and --deep-lessons without --changed-since', () => {
    expect(() => parseArgs(['--only', 'nope'])).toThrow(/Unknown step/);
    expect(() => parseArgs(['--bogus'])).toThrow(/Unknown option/);
    expect(() => parseArgs(['--deep-lessons'])).toThrow(/requires --changed-since/);
    expect(() => parseArgs(['--changed-since'])).toThrow(/Missing git ref/);
    expect(() => parseArgs(['--pr-body'])).toThrow(/Missing file path/);
  });
  it('enables shell execution only for Windows .cmd/.bat shims', () => {
    expect(needsShell('npm.cmd', 'win32')).toBe(true);
    expect(needsShell('script.BAT', 'win32')).toBe(true);
    expect(needsShell('node.exe', 'win32')).toBe(false);
    expect(needsShell('npm', 'linux')).toBe(false);
    expect(needsShell('npm.cmd', 'darwin')).toBe(false);
  });
  it('documents silent npm or direct node invocation for clean --json stdout', () => {
    expect(USAGE).toContain('npm run -s verify:local');
    expect(USAGE).toContain('node scripts/verify-local.ts');
  });
});

describe('runLocalVerification', () => {
  it('runs all core steps locally with the fake Coach and cleans up the verify-mode app', () => {
    const { calls, deps } = makeFakeDeps();
    const report = runLocalVerification({}, deps);

    expect(report.ok).toBe(true);
    expect(report.sha).toBe('a'.repeat(40));
    expect(report.branch).toBe('devin/local-verify');
    expect(report.dirty).toBe(false);
    expect(report.steps.map((s) => s.name)).toEqual([...ALL_STEPS]);
    expect(report.steps.every((s) => s.status === 'passed')).toBe(true);

    expect(calls.some((c) => c.args.join(' ') === 'scripts/real-coach-check.ts --fake')).toBe(true);
    expect(calls.some((c) => c.args.join(' ') === 'packages/backend/src/coachctl/main.ts doctor --run run-test-1')).toBe(true);
    expect(calls.some((c) => c.args.join(' ') === 'packages/backend/src/coachctl/main.ts cleanup --run run-test-1')).toBe(true);
  });

  it('records skipped journeys honestly as skipped, never passed', () => {
    const { deps } = makeFakeDeps();
    const report = runLocalVerification({ only: ['typecheck', 'journeys'], skipJourneys: true }, deps);

    expect(report.ok).toBe(true);
    expect(report.steps.map((s) => [s.name, s.status])).toEqual([
      ['typecheck', 'passed'],
      ['journeys', 'skipped'],
    ]);
  });

  it('fails the lessons step when data/lessons/ has uncommitted drift', () => {
    const { deps } = makeFakeDeps({
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD') return ok('b'.repeat(40));
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('main');
        if (cmd === 'git' && args[0] === 'status' && args.includes('data/lessons/')) {
          return ok(' M data/lessons/index.json\n');
        }
        return ok();
      },
    });
    const report = runLocalVerification({ only: ['lessons'] }, deps);
    expect(report.ok).toBe(false);
    expect(report.steps[0]?.status).toBe('failed');
    expect(report.steps[0]?.error).toContain('data/lessons/index.json');
  });

  it('always cleans up the verify-mode instance even when coachctl doctor fails', () => {
    const { calls, deps } = makeFakeDeps({
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('c'.repeat(40));
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (args[0] === 'packages/backend/src/verify/launch.ts') return ok(JSON.stringify({ ok: true, runId: 'run-fail-9' }));
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'doctor') return fail('pairing guard failed', 1);
        return ok();
      },
    });
    const report = runLocalVerification({ only: ['verify-app'] }, deps);
    expect(report.ok).toBe(false);
    expect(report.steps[0]?.status).toBe('failed');
    expect(report.steps[0]?.error).toContain('coachctl doctor failed');
    expect(calls.some((c) => c.args.join(' ') === 'packages/backend/src/coachctl/main.ts cleanup --run run-fail-9')).toBe(true);
  });

  it('fails verify-app when coachctl cleanup exits non-zero or skips stopping the run', () => {
    const failedCleanup = makeFakeDeps({
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('c'.repeat(40));
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (args[0] === 'packages/backend/src/verify/launch.ts') return ok(JSON.stringify({ ok: true, runId: 'run-clean-1' }));
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'doctor') return ok(JSON.stringify({ healthy: true, checks: [] }));
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'cleanup') return fail('permission denied', 1);
        return ok();
      },
    });
    const r1 = runLocalVerification({ only: ['verify-app'] }, failedCleanup.deps);
    expect(r1.ok).toBe(false);
    expect(r1.steps[0]?.status).toBe('failed');
    expect(r1.steps[0]?.error).toContain('coachctl cleanup failed');

    const skippedCleanup = makeFakeDeps({
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('c'.repeat(40));
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (args[0] === 'packages/backend/src/verify/launch.ts') return ok(JSON.stringify({ ok: true, runId: 'run-clean-2' }));
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'doctor') return ok(JSON.stringify({ healthy: true, checks: [] }));
        if (args[0] === 'packages/backend/src/coachctl/main.ts' && args[1] === 'cleanup') {
          return ok(JSON.stringify({ ok: true, runs: [{ runId: 'run-clean-2', skipped: 'pid 123 is not this run\'s process' }] }));
        }
        return ok();
      },
    });
    const r2 = runLocalVerification({ only: ['verify-app'] }, skippedCleanup.deps);
    expect(r2.ok).toBe(false);
    expect(r2.steps[0]?.status).toBe('failed');
    expect(r2.steps[0]?.error).toContain('coachctl cleanup skipped stopping');
  });

  it('validates PR descriptions and classifies protected/Coach paths locally, writing report files with --out', () => {
    const validPrBody = [
      '## What changed',
      'Local verification runner.',
      'Closes #112',
      '## Done means',
      '- [x] Local checks pass',
      '## How this was made',
      'Made with Devin.',
      '- [x] Automated tests',
      'Not tested: nothing.',
      '## Evidence',
      'All steps passed.',
    ].join('\n');

    const { written, dirs, deps } = makeFakeDeps({
      files: {
        'pr.md': validPrBody,
        '.github/protected-paths.txt': '.github/\nscripts/verify-local.ts\n',
        '.github/coach-paths.txt': 'packages/backend/src/coach/\n',
      },
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD') return ok('d'.repeat(40));
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('feature');
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (cmd === 'git' && args[0] === 'diff') {
          return ok('scripts/verify-local.ts\npackages/backend/src/coach/service.ts\nREADME.md\n');
        }
        return ok();
      },
    });

    const report = runLocalVerification(
      { only: ['paths'], changedSince: 'origin/main', prBodyPath: 'pr.md', outDir: '/tmp/verify-out' },
      deps,
    );

    expect(report.ok).toBe(true);
    expect(report.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(report.protectedPaths).toEqual(['scripts/verify-local.ts']);
    expect(report.coachPaths).toEqual(['packages/backend/src/coach/service.ts']);
    expect(report.prDescription?.closedIssues).toEqual([112]);
    expect(report.prDescription?.labels).toEqual([]);
    expect(dirs).toEqual(['/tmp/verify-out']);
    expect(written['/tmp/verify-out/verify-local.json']).toContain('"ok": true');
    const md = written['/tmp/verify-out/verify-local.md'] ?? '';
    expect(md).toContain('### Local verification (PASS)');
    expect(md).toContain('Local PR metadata (evaluated from PR body, independent of GitHub labels): closes #112; missing-record labels: none (complete).');
    expect(md).toContain('Protected paths touched (1)');
    expect(md).toContain('Coach paths touched (1)');
  });

  it('fails pr-description when the PR body is missing required sections', () => {
    const { deps } = makeFakeDeps({
      files: { 'empty-pr.md': '## What changed\n\nNothing yet.\n' },
    });
    const report = runLocalVerification({ only: ['paths'], prBodyPath: 'empty-pr.md' }, deps);
    expect(report.ok).toBe(false);
    expect(report.prDescription?.labels).toContain('no-evidence');
    expect(report.prDescription?.labels).toContain('no-spec');
    expect(formatMarkdownReport(report)).toContain('#### Failure details');
  });

  it('retains base-ref protected and Coach path rules even when a PR narrows those lists', () => {
    const { deps } = makeFakeDeps({
      files: {
        '.github/protected-paths.txt': '',
        '.github/coach-paths.txt': '',
      },
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('e'.repeat(40));
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (cmd === 'git' && args[0] === 'diff') {
          return ok('scripts/pr-description.ts\npackages/backend/src/coach/service.ts\n');
        }
        if (cmd === 'git' && args[0] === 'show' && args[1] === 'origin/main:.github/protected-paths.txt') {
          return ok('scripts/pr-description.ts\n');
        }
        if (cmd === 'git' && args[0] === 'show' && args[1] === 'origin/main:.github/coach-paths.txt') {
          return ok('packages/backend/src/coach/\n');
        }
        return ok();
      },
    });
    const report = runLocalVerification({ only: ['paths'], changedSince: 'origin/main' }, deps);
    expect(report.protectedPaths).toEqual(['scripts/pr-description.ts']);
    expect(report.coachPaths).toEqual(['packages/backend/src/coach/service.ts']);
  });

  it('passes --no-renames to git diff so renamed protected/Coach files keep their original paths', () => {
    const { calls, deps } = makeFakeDeps({
      files: {
        '.github/protected-paths.txt': '.github/\n',
        '.github/coach-paths.txt': '',
      },
      exec: (cmd, args) => {
        if (cmd === 'git' && args[0] === 'rev-parse') return ok('f'.repeat(40));
        if (cmd === 'git' && args[0] === 'status') return ok('');
        if (cmd === 'git' && args[0] === 'diff') return ok('.github/old-rule.yml\ndocs/new-rule.yml\n');
        if (cmd === 'git' && args[0] === 'show') return fail('not found', 128);
        return ok();
      },
    });
    const report = runLocalVerification({ only: ['paths'], changedSince: 'origin/main' }, deps);
    expect(calls.some((c) => c.cmd === 'git' && c.args.join(' ') === 'diff --no-renames --name-only origin/main...HEAD')).toBe(true);
    expect(report.protectedPaths).toEqual(['.github/old-rule.yml']);
  });
});
