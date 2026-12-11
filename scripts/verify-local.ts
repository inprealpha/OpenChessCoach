// Local, deterministic verification for OpenChessCoach with no hosted CI or live AI dependency.
//
// Runs the full verification gate on the current machine using only local tools and the fake Coach:
//   typecheck       strict TypeScript + Svelte check (`npm run typecheck`)
//   lint            ESLint + glossary lint (`npm run lint`)
//   paths           CODEOWNERS matches .github/protected-paths.txt (`npm run check:paths`)
//   lessons         rebuilds data/lessons/ from sources and fails on any uncommitted drift
//   build           web + backend build (`npm run build`)
//   test            unit, golden, data, protocol and ADR tests (`npm test`)
//   coach-protocol  exercises every Coach job through the protocol with the fake Coach
//   journeys        Playwright Player journeys with the fake Coach (`npm run test:journeys`)
//   verify-app      launches a disposable verify-mode instance, runs `coachctl doctor`, cleans up
//
// Optional local PR checks (replace hosted pr-labels.yml without touching GitHub):
//   --pr-body <file>       validate PR description record/evidence/spec/Done-means locally
//   --changed-since <ref>  classify changed files against protected-paths and coach-paths
//   --deep-lessons         also run deep lesson Engine check (needs --changed-since and network for tablebase)
//
// Other options:
//   --only <a,b,...>       run only the listed steps (unselected steps are omitted, never marked passed)
//   --skip-journeys        skip Playwright journeys (recorded as skipped, never passed)
//   --json                 print the structured JSON report to stdout
//   --out <dir>            write verify-local.json and verify-local.md into <dir>
//   --help                 print usage
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closedIssues,
  hasEvidence,
  labelsFor,
  testingRecordProblems,
  unprovenProblems,
} from './pr-description.ts';
import { matching, readList } from './protected-paths.ts';

export const ALL_STEPS = [
  'typecheck',
  'lint',
  'paths',
  'lessons',
  'build',
  'test',
  'coach-protocol',
  'journeys',
  'verify-app',
] as const;

export type CoreStepName = (typeof ALL_STEPS)[number];
export type StepName = CoreStepName | 'deep-lessons' | 'pr-description';
export type StepStatus = 'passed' | 'failed' | 'skipped';

export interface StepResult {
  name: StepName;
  status: StepStatus;
  durationMs: number;
  detail?: string;
  error?: string;
}

export interface PrDescriptionSummary {
  closedIssues: number[];
  labels: string[];
  problems: string[];
}

export interface VerifyLocalReport {
  ok: boolean;
  verifiedAt: string;
  sha: string;
  branch: string;
  dirty: boolean;
  steps: StepResult[];
  changedFiles?: string[];
  protectedPaths?: string[];
  coachPaths?: string[];
  prDescription?: PrDescriptionSummary;
}

export interface VerifyLocalOptions {
  only?: CoreStepName[];
  skipJourneys?: boolean;
  deepLessons?: boolean;
  changedSince?: string;
  prBodyPath?: string;
  json?: boolean;
  outDir?: string;
  help?: boolean;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface RunnerDeps {
  exec: (cmd: string, args: readonly string[]) => CommandResult;
  readFile: (path: string) => string;
  writeFile: (path: string, content: string) => void;
  mkdir: (path: string) => void;
  now: () => number;
  log: (line: string) => void;
}

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm';

export const USAGE = [
  'Usage: npm run -s verify:local -- [options]',
  '   or: node scripts/verify-local.ts [options]',
  '',
  'Runs deterministic local verification with no hosted CI or live AI provider.',
  '',
  'Options:',
  `  --only <steps>          Comma-separated subset of: ${ALL_STEPS.join(', ')}`,
  '  --skip-journeys         Skip Playwright journeys (recorded as skipped, never passed)',
  '  --changed-since <ref>   List changed files and protected/Coach path matches against <ref>',
  '  --deep-lessons          Run deep Lesson Engine check on changed moves (requires --changed-since; uses network for tablebase)',
  '  --pr-body <file>        Validate a PR description file locally (evidence, testing record, issue, Done means)',
  '  --json                  Print valid JSON to stdout (use -s with npm run, or invoke node directly)',
  '  --out <dir>             Write verify-local.json and verify-local.md into <dir>',
  '  --help                  Show this help message',
].join('\n');

function isCoreStep(name: string): name is CoreStepName {
  return (ALL_STEPS as readonly string[]).includes(name);
}

/** Parses CLI arguments; throws on unknown flags or invalid step names. */
export function parseArgs(argv: readonly string[]): VerifyLocalOptions {
  const opts: VerifyLocalOptions = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--help' || a === '-h') {
      opts.help = true;
    } else if (a === '--skip-journeys') {
      opts.skipJourneys = true;
    } else if (a === '--deep-lessons') {
      opts.deepLessons = true;
    } else if (a === '--json') {
      opts.json = true;
    } else if (a === '--only') {
      const raw = argv[++i];
      if (!raw) throw new Error('Missing value for --only.');
      const names = raw.split(',').map((s) => s.trim()).filter(Boolean);
      if (!names.length) throw new Error('Empty step list for --only.');
      const parsed: CoreStepName[] = [];
      for (const name of names) {
        if (!isCoreStep(name)) {
          throw new Error(`Unknown step "${name}". Valid steps: ${ALL_STEPS.join(', ')}.`);
        }
        if (!parsed.includes(name)) parsed.push(name);
      }
      opts.only = parsed;
    } else if (a === '--changed-since') {
      const ref = argv[++i];
      if (!ref) throw new Error('Missing git ref for --changed-since.');
      opts.changedSince = ref;
    } else if (a === '--pr-body') {
      const file = argv[++i];
      if (!file) throw new Error('Missing file path for --pr-body.');
      opts.prBodyPath = file;
    } else if (a === '--out') {
      const dir = argv[++i];
      if (!dir) throw new Error('Missing directory path for --out.');
      opts.outDir = dir;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  if (opts.deepLessons && !opts.changedSince) {
    throw new Error('--deep-lessons requires --changed-since <ref>.');
  }
  return opts;
}

/** Resolves the ordered list of core steps to consider for a run. */
export function selectedSteps(opts: VerifyLocalOptions): CoreStepName[] {
  return opts.only ? [...opts.only] : [...ALL_STEPS];
}

/** Returns true when Node requires a shell to execute a Windows batch shim such as npm.cmd. */
export function needsShell(cmd: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
}

function defaultExec(cmd: string, args: readonly string[]): CommandResult {
  try {
    const stdout = execFileSync(cmd, [...args], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      shell: needsShell(cmd),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { stdout, stderr: '', exitCode: 0 };
  } catch (err) {
    const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    const stdout = typeof e.stdout === 'string' ? e.stdout : e.stdout ? e.stdout.toString('utf8') : '';
    const stderr = typeof e.stderr === 'string' ? e.stderr : e.stderr ? e.stderr.toString('utf8') : (e.message ?? String(err));
    return { stdout, stderr, exitCode: typeof e.status === 'number' ? e.status : 1 };
  }
}

function trimOutput(stdout: string, stderr: string, maxChars = 1200): string {
  const combined = [stderr.trim(), stdout.trim()].filter(Boolean).join('\n').trim();
  if (!combined) return 'Command failed with no output.';
  if (combined.length <= maxChars) return combined;
  return `…${combined.slice(combined.length - maxChars)}`;
}

function readGitInfo(exec: RunnerDeps['exec']): { sha: string; branch: string; dirty: boolean } {
  const shaRes = exec('git', ['rev-parse', 'HEAD']);
  const branchRes = exec('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  const statusRes = exec('git', ['status', '--porcelain']);
  return {
    sha: shaRes.exitCode === 0 ? shaRes.stdout.trim() : 'unknown',
    branch: branchRes.exitCode === 0 ? branchRes.stdout.trim() : 'unknown',
    dirty: statusRes.exitCode === 0 ? statusRes.stdout.trim().length > 0 : false,
  };
}

function runCommandStep(
  name: StepName,
  cmd: string,
  args: readonly string[],
  deps: RunnerDeps,
  detail?: string,
): StepResult {
  const start = deps.now();
  const res = deps.exec(cmd, args);
  const durationMs = Math.max(0, deps.now() - start);
  if (res.exitCode === 0) {
    return { name, status: 'passed', durationMs, ...(detail ? { detail } : {}) };
  }
  return {
    name,
    status: 'failed',
    durationMs,
    error: trimOutput(res.stdout, res.stderr),
  };
}

function runLessonsStep(deps: RunnerDeps): StepResult {
  const start = deps.now();
  const build = deps.exec(process.execPath, ['data-prep/lessons.ts']);
  if (build.exitCode !== 0) {
    return {
      name: 'lessons',
      status: 'failed',
      durationMs: Math.max(0, deps.now() - start),
      error: trimOutput(build.stdout, build.stderr),
    };
  }
  const diff = deps.exec('git', ['status', '--porcelain', '--', 'data/lessons/']);
  const durationMs = Math.max(0, deps.now() - start);
  if (diff.exitCode !== 0) {
    return { name: 'lessons', status: 'failed', durationMs, error: trimOutput(diff.stdout, diff.stderr) };
  }
  if (diff.stdout.trim()) {
    return {
      name: 'lessons',
      status: 'failed',
      durationMs,
      error: `data/lessons/ is out of date with data/lesson-sources/:\n${diff.stdout.trim()}`,
    };
  }
  return { name: 'lessons', status: 'passed', durationMs, detail: 'data/lessons/ matches data/lesson-sources/' };
}

function runVerifyAppStep(deps: RunnerDeps): StepResult {
  const start = deps.now();
  const launch = deps.exec(process.execPath, ['packages/backend/src/verify/launch.ts']);
  if (launch.exitCode !== 0) {
    return {
      name: 'verify-app',
      status: 'failed',
      durationMs: Math.max(0, deps.now() - start),
      error: `Failed to launch verify-mode app: ${trimOutput(launch.stdout, launch.stderr)}`,
    };
  }

  let runId: string | undefined;
  try {
    const parsed = JSON.parse(launch.stdout.trim()) as { ok?: boolean; runId?: string };
    if (!parsed.ok || !parsed.runId) {
      throw new Error('Launch output did not report ok: true and runId.');
    }
    runId = parsed.runId;
  } catch (err) {
    return {
      name: 'verify-app',
      status: 'failed',
      durationMs: Math.max(0, deps.now() - start),
      error: `Could not parse verify-mode launch output: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let doctorError: string | undefined;
  let checkCount = 0;
  try {
    const doctor = deps.exec(process.execPath, ['packages/backend/src/coachctl/main.ts', 'doctor', '--run', runId]);
    if (doctor.exitCode !== 0) {
      doctorError = `coachctl doctor failed for ${runId}: ${trimOutput(doctor.stdout, doctor.stderr)}`;
    } else {
      try {
        const parsed = JSON.parse(doctor.stdout.trim()) as { healthy?: boolean; checks?: unknown[] };
        if (!parsed.healthy) {
          doctorError = `coachctl doctor reported unhealthy for ${runId}.`;
        } else {
          checkCount = Array.isArray(parsed.checks) ? parsed.checks.length : 0;
        }
      } catch {
        // doctor exited 0; continue
      }
    }
  } finally {
    const cleanup = deps.exec(process.execPath, ['packages/backend/src/coachctl/main.ts', 'cleanup', '--run', runId]);
    let cleanupError: string | undefined;
    if (cleanup.exitCode !== 0) {
      cleanupError = `coachctl cleanup failed for ${runId}: ${trimOutput(cleanup.stdout, cleanup.stderr)}`;
    } else {
      try {
        const parsed = JSON.parse(cleanup.stdout.trim()) as { ok?: boolean; runs?: { runId?: string; skipped?: string }[] };
        if (parsed.ok === false) {
          cleanupError = `coachctl cleanup reported ok: false for ${runId}.`;
        } else {
          const skipped = parsed.runs?.find((r) => Boolean(r.skipped));
          if (skipped?.skipped) {
            cleanupError = `coachctl cleanup skipped stopping ${runId}: ${skipped.skipped}`;
          }
        }
      } catch {
        // cleanup exited 0 without JSON
      }
    }
    if (cleanupError) {
      doctorError = doctorError ? `${doctorError}\n${cleanupError}` : cleanupError;
    }
  }

  const durationMs = Math.max(0, deps.now() - start);
  if (doctorError) {
    return { name: 'verify-app', status: 'failed', durationMs, error: doctorError };
  }
  return {
    name: 'verify-app',
    status: 'passed',
    durationMs,
    detail: checkCount ? `${runId}: doctor healthy (${checkCount} checks), cleaned up` : `${runId}: doctor healthy, cleaned up`,
  };
}

function runPrDescriptionStep(prBodyPath: string, deps: RunnerDeps): { step: StepResult; summary: PrDescriptionSummary } {
  const start = deps.now();
  const body = deps.readFile(prBodyPath);
  const issues = closedIssues(body);
  const labels = labelsFor(body);
  const problems: string[] = [];
  if (!hasEvidence(body)) problems.push('The Evidence section is empty.');
  problems.push(...testingRecordProblems(body));
  if (!issues.length) problems.push('The description closes no issue: write "Closes #<number>".');
  problems.push(...unprovenProblems(body));
  const durationMs = Math.max(0, deps.now() - start);
  const summary: PrDescriptionSummary = { closedIssues: issues, labels, problems };
  if (labels.length === 0) {
    const closesNote = issues.length ? ` (closes ${issues.map((n) => `#${n}`).join(', ')})` : '';
    return {
      step: { name: 'pr-description', status: 'passed', durationMs, detail: `PR description record is complete${closesNote}` },
      summary,
    };
  }
  return {
    step: {
      name: 'pr-description',
      status: 'failed',
      durationMs,
      error: `Missing PR record (${labels.join(', ')}): ${problems.join(' ')}`,
    },
    summary,
  };
}

function readPathListWithBase(ref: string, relPath: string, deps: RunnerDeps): string[] {
  const local = readList(deps.readFile(join(ROOT, relPath)));
  const base = deps.exec('git', ['show', `${ref}:${relPath}`]);
  if (base.exitCode !== 0) return local;
  return [...new Set([...readList(base.stdout), ...local])];
}

function classifyChangedFiles(
  ref: string,
  deps: RunnerDeps,
): { changedFiles: string[]; protectedPaths: string[]; coachPaths: string[] } {
  const diff = deps.exec('git', ['diff', '--no-renames', '--name-only', `${ref}...HEAD`]);
  if (diff.exitCode !== 0) {
    throw new Error(`Could not diff against ${ref}: ${trimOutput(diff.stdout, diff.stderr)}`);
  }
  const changedFiles = diff.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  const protectedList = readPathListWithBase(ref, '.github/protected-paths.txt', deps);
  const coachList = readPathListWithBase(ref, '.github/coach-paths.txt', deps);
  return {
    changedFiles,
    protectedPaths: matching(changedFiles, protectedList),
    coachPaths: matching(changedFiles, coachList),
  };
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Formats a Markdown summary suitable for pasting into a PR's Evidence section. */
export function formatMarkdownReport(report: VerifyLocalReport): string {
  const lines: string[] = [
    `### Local verification (${report.ok ? 'PASS' : 'FAIL'})`,
    '',
    `- Commit: \`${report.sha}\` (branch \`${report.branch}\`${report.dirty ? ', uncommitted changes present' : ', clean working tree'})`,
    `- Verified at: \`${report.verifiedAt}\` on local machine (no hosted CI, no live AI provider; independent of GitHub labels/statuses, which may be stale if hosted workflows failed to run)`,
    '',
    '| Step | Status | Duration | Notes |',
    '| --- | --- | --- | --- |',
  ];
  for (const s of report.steps) {
    const note = s.detail ?? (s.error ? s.error.split('\n')[0] : '');
    lines.push(`| \`${s.name}\` | ${s.status} | ${formatDuration(s.durationMs)} | ${note} |`);
  }
  if (report.prDescription) {
    const closes = report.prDescription.closedIssues.length
      ? report.prDescription.closedIssues.map((n) => `#${n}`).join(', ')
      : 'none';
    const labels = report.prDescription.labels.length
      ? report.prDescription.labels.map((l) => `\`${l}\``).join(', ')
      : 'none (complete)';
    lines.push('', `Local PR metadata (evaluated from PR body, independent of GitHub labels): closes ${closes}; missing-record labels: ${labels}.`);
  }
  if (report.protectedPaths && report.protectedPaths.length > 0) {
    lines.push('', `Protected paths touched (${report.protectedPaths.length}): ${report.protectedPaths.map((p) => `\`${p}\``).join(', ')}`);
  }
  if (report.coachPaths && report.coachPaths.length > 0) {
    lines.push('', `Coach paths touched (${report.coachPaths.length}): ${report.coachPaths.map((p) => `\`${p}\``).join(', ')}`);
  }
  const failed = report.steps.filter((s) => s.status === 'failed' && s.error);
  if (failed.length > 0) {
    lines.push('', '#### Failure details');
    for (const s of failed) {
      lines.push('', `**${s.name}**`, '', '```text', s.error!, '```');
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Runs local verification and returns the structured report. */
export function runLocalVerification(
  opts: VerifyLocalOptions,
  overrides: Partial<RunnerDeps> = {},
): VerifyLocalReport {
  const deps: RunnerDeps = {
    exec: overrides.exec ?? defaultExec,
    readFile: overrides.readFile ?? ((p) => readFileSync(p, 'utf8')),
    writeFile: overrides.writeFile ?? ((p, content) => writeFileSync(p, content, 'utf8')),
    mkdir: overrides.mkdir ?? ((p) => { mkdirSync(p, { recursive: true }); }),
    now: overrides.now ?? Date.now,
    log: overrides.log ?? ((line) => { process.stderr.write(`${line}\n`); }),
  };

  const git = readGitInfo(deps.exec);
  const steps: StepResult[] = [];
  const plan = selectedSteps(opts);

  for (const step of plan) {
    if (step === 'journeys' && opts.skipJourneys) {
      deps.log('[-] journeys: skipped (--skip-journeys)');
      steps.push({ name: 'journeys', status: 'skipped', durationMs: 0, detail: 'Skipped via --skip-journeys' });
      continue;
    }
    deps.log(`[..] ${step}`);
    let result: StepResult;
    switch (step) {
      case 'typecheck':
        result = runCommandStep('typecheck', NPM_CMD, ['run', 'typecheck'], deps);
        break;
      case 'lint':
        result = runCommandStep('lint', NPM_CMD, ['run', 'lint'], deps);
        break;
      case 'paths':
        result = runCommandStep('paths', NPM_CMD, ['run', 'check:paths'], deps);
        break;
      case 'lessons':
        result = runLessonsStep(deps);
        break;
      case 'build':
        result = runCommandStep('build', NPM_CMD, ['run', 'build'], deps);
        break;
      case 'test':
        result = runCommandStep('test', NPM_CMD, ['test'], deps);
        break;
      case 'coach-protocol':
        result = runCommandStep(
          'coach-protocol',
          process.execPath,
          ['scripts/real-coach-check.ts', '--fake'],
          deps,
          'All Coach jobs checked with fake Coach (no live AI)',
        );
        break;
      case 'journeys':
        result = runCommandStep('journeys', NPM_CMD, ['run', 'test:journeys'], deps);
        break;
      case 'verify-app':
        result = runVerifyAppStep(deps);
        break;
    }
    deps.log(`[${result.status === 'passed' ? 'ok' : 'FAIL'}] ${step} (${formatDuration(result.durationMs)})`);
    steps.push(result);
  }

  let changedFiles: string[] | undefined;
  let protectedPaths: string[] | undefined;
  let coachPaths: string[] | undefined;
  if (opts.changedSince) {
    const classified = classifyChangedFiles(opts.changedSince, deps);
    changedFiles = classified.changedFiles;
    protectedPaths = classified.protectedPaths;
    coachPaths = classified.coachPaths;
    if (opts.deepLessons) {
      deps.log('[..] deep-lessons');
      const deep = runCommandStep(
        'deep-lessons',
        process.execPath,
        ['data-prep/engine-check.ts', '--deep', `--changed-since=${opts.changedSince}`],
        deps,
      );
      deps.log(`[${deep.status === 'passed' ? 'ok' : 'FAIL'}] deep-lessons (${formatDuration(deep.durationMs)})`);
      steps.push(deep);
    }
  }

  let prDescription: PrDescriptionSummary | undefined;
  if (opts.prBodyPath) {
    deps.log('[..] pr-description');
    const checked = runPrDescriptionStep(opts.prBodyPath, deps);
    prDescription = checked.summary;
    deps.log(`[${checked.step.status === 'passed' ? 'ok' : 'FAIL'}] pr-description (${formatDuration(checked.step.durationMs)})`);
    steps.push(checked.step);
  }

  const ok = steps.every((s) => s.status !== 'failed');
  const report: VerifyLocalReport = {
    ok,
    verifiedAt: new Date(deps.now()).toISOString(),
    ...git,
    steps,
    ...(changedFiles ? { changedFiles, protectedPaths, coachPaths } : {}),
    ...(prDescription ? { prDescription } : {}),
  };

  if (opts.outDir) {
    deps.mkdir(opts.outDir);
    deps.writeFile(join(opts.outDir, 'verify-local.json'), `${JSON.stringify(report, null, 2)}\n`);
    deps.writeFile(join(opts.outDir, 'verify-local.md'), formatMarkdownReport(report));
  }

  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let opts: VerifyLocalOptions;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n\n${USAGE}\n`);
    process.exit(2);
  }
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    process.exit(0);
  }
  try {
    const report = runLocalVerification(opts);
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(formatMarkdownReport(report));
    }
    process.exit(report.ok ? 0 : 1);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}
