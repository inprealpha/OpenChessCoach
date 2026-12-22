// The independent Verdict (ADR 0013), advice that runs on request (ADR 0015). `.github/workflows/verdict.yml` runs a fresh judge session
// (Codex, Claude, or free OpenCode in configured priority order) that did not write the PR; it
// writes `verdict.json` (and `verdict.md`, the comment) and this script turns them into the
// "Verdict" status on the PR's head commit and a PR comment. A missing or malformed verdict posts
// an error, so a judge that crashed or ran out of time never reads as a pass.
//
//   node scripts/verdict.ts --post <dir> --pr <n> --sha <sha> [--run-url <url>] [--local --judge-agent <name>]
//       read <dir>/verdict.json, <dir>/verdict.md and optional <dir>/judge-meta.json, post the
//       status and comment on the PR; if the judge job wrote <dir>/skipped instead, post that
//       reason as an error and no comment
//   node scripts/verdict.ts --status <state> --sha <sha> --description <text> [--context <name>]
//       post a status the workflow decides on its own (pending while it judges, or why it couldn't),
//       on "Verdict" unless --context names another (the workflow posts "real Coach" this way)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JudgeMeta } from './run-judge.ts';

export const VERDICT_CONTEXT = 'Verdict';
/** GitHub cuts a status description at 140 characters. */
const MAX_DESCRIPTION = 140;
/** A Verdict comment from a run that started the judge starts with this, so the workflow can count them. */
export const COMMENT_MARKER = '<!-- verdict';

/** FAIL is a defect the judge reproduced; UNPROVEN is a point it couldn't check, with no defect seen. */
export type VerdictWord = 'PASS' | 'PASS+NOTES' | 'UNPROVEN' | 'FAIL';
const WORDS: readonly unknown[] = ['PASS', 'PASS+NOTES', 'UNPROVEN', 'FAIL'] satisfies VerdictWord[];
export type StatusState = 'success' | 'failure' | 'error' | 'pending';

export interface JudgeVerdict {
  verdict: VerdictWord;
  summary: string;
}

/** Reads the judge's verdict.json; anything but a known verdict word with a summary is no verdict. */
export function parseVerdict(text: string | undefined): JudgeVerdict | undefined {
  if (!text) return undefined;
  try {
    const v = JSON.parse(text) as Partial<JudgeVerdict>;
    if (v.verdict && WORDS.includes(v.verdict) && typeof v.summary === 'string' && v.summary.trim()) {
      return { verdict: v.verdict, summary: v.summary.trim() };
    }
  } catch {
    // fall through
  }
  return undefined;
}

/** Reads optional judge-meta.json written by scripts/run-judge.ts. */
export function parseJudgeMeta(text: string | undefined): JudgeMeta | undefined {
  if (!text) return undefined;
  try {
    const parsed = JSON.parse(text) as Partial<JudgeMeta>;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.attempts)) {
      return {
        provider: parsed.provider ?? null,
        weakerJudge: Boolean(parsed.weakerJudge),
        source: parsed.source === 'local' ? 'local' : 'ci',
        ...(parsed.judgeAgent ? { judgeAgent: parsed.judgeAgent } : {}),
        ...(parsed.model ? { model: parsed.model } : {}),
        ...(parsed.allProvidersFailed ? { allProvidersFailed: true } : {}),
        attempts: parsed.attempts,
      };
    }
  } catch {
    // fall through
  }
  return undefined;
}

export function clip(text: string, max = MAX_DESCRIPTION): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

function judgeTag(meta: JudgeMeta | undefined): string {
  if (!meta) return '';
  if (meta.source === 'local') {
    return meta.judgeAgent ? ` [local: ${meta.judgeAgent}]` : ' [local]';
  }
  if (meta.weakerJudge && meta.provider) {
    return ` [weaker judge: ${meta.provider}]`;
  }
  if (meta.provider) {
    return ` (${meta.provider})`;
  }
  return '';
}

/** The status a verdict posts: PASS and PASS+NOTES pass, FAIL fails; UNPROVEN and no verdict are errors. */
export function statusFor(verdict: JudgeVerdict | undefined, started = true, meta?: JudgeMeta): { state: StatusState; description: string } {
  if (!verdict && !started) return { state: 'error', description: "The judge didn't start (setting up the app failed): comment /verdict to try again" };
  if (!verdict && meta?.allProvidersFailed) {
    return {
      state: 'error',
      description: clip('No CI judge available (all providers failed or unconfigured): run independent local fallback or comment /verdict'),
    };
  }
  if (!verdict) return { state: 'error', description: 'The judge gave no verdict (it crashed, ran out of time or hit its spending limit): comment /verdict to run it again' };
  const tag = judgeTag(meta).trim();
  const body = tag ? `${tag} ${verdict.summary}` : verdict.summary;
  const state = verdict.verdict === 'FAIL' ? 'failure' : verdict.verdict === 'UNPROVEN' ? 'error' : 'success';
  return { state, description: clip(`${verdict.verdict}: ${body}`) };
}

/** A judge job that stopped because the PR changed posts its reason as an error, and no comment. */
export function skippedStatus(reason: string | undefined): { state: StatusState; description: string } | undefined {
  return reason?.trim() ? { state: 'error', description: clip(reason) } : undefined;
}

/**
 * The PR comment: the verdict and its commit, the judge's own write-up, and the run. It carries the
 * marker only when the judge started, so a run that failed while setting up uses none of the limits.
 */
export function commentFor(
  verdict: JudgeVerdict | undefined,
  body: string | undefined,
  sha: string,
  runUrl?: string,
  started = true,
  meta?: JudgeMeta,
): string {
  const head = verdict ? `## Verdict: ${verdict.verdict}\n\n${verdict.summary}` : `## Verdict: none\n\n${statusFor(undefined, started, meta).description.replace('/verdict', '`/verdict`')}.`;
  const parts = [...(started ? [`${COMMENT_MARKER} sha=${sha} -->`] : []), head];

  if (meta?.weakerJudge && verdict) {
    parts.push(`> **Weaker judge notice:** No paid CI provider was available, so this Verdict ran on free **${meta.provider ?? 'opencode'}** models. Review carefully before merging.`);
  }
  if (meta?.source === 'local') {
    const who = meta.judgeAgent ? `**${meta.judgeAgent}**` : 'an independent agent';
    parts.push(`> **Local independent fallback:** Ran on an agent machine by ${who} (separate from the agent that wrote this PR) because no CI provider was available.`);
  }

  const judgeLine = meta?.provider
    ? `Judge: \`${meta.provider}\`${meta.model ? ` (\`${meta.model}\`)` : ''}${meta.weakerJudge ? ' — weaker free fallback' : ''}. `
    : '';
  parts.push(`${judgeLine}For commit ${sha}. It says nothing about later commits, and it never blocks a merge.`);

  if (!verdict && meta?.allProvidersFailed && meta.attempts.length) {
    const attemptLines = meta.attempts
      .map((a) => `- **${a.provider}**${a.model ? ` (\`${a.model}\`)` : ''}: ${a.outcome}${a.reason ? ` (${a.reason})` : ''}`)
      .join('\n');
    parts.push(`### CI providers tried\n\n${attemptLines}\n\nThe PR can merge without a Verdict. If you still want one, have a **separate agent** (not the one that wrote the PR) run the Verdict locally and post it with \`node scripts/verdict.ts --post <dir> --pr <n> --sha ${sha} --local --judge-agent <name>\` (see \`docs/ci-providers.md\`).`);
  }

  if (verdict && body?.trim()) parts.push(body.trim());
  if (runUrl) {
    parts.push(`Screenshots, logs and the judge's full output: [the workflow run](${runUrl}) (artifact \`verdict-evidence\`).`);
  }
  return `${parts.join('\n\n')}\n`;
}

/** Runs gh, up to three times: one failed call (GitHub answered once with an empty body) mustn't leave a stale status. */
function gh(args: string[], input?: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync('gh', args, { input, stdio: [input === undefined ? 'ignore' : 'pipe', 'ignore', 'inherit'] });
      return;
    } catch (err) {
      if (attempt === 3) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 5000);
    }
  }
}

function postStatus(sha: string, state: StatusState, description: string, context = VERDICT_CONTEXT): void {
  gh(['api', `repos/{owner}/{repo}/statuses/${sha}`, '-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${clip(description)}`]);
}

function arg(name: string): string {
  const i = process.argv.indexOf(name);
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function optionalArg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function read(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    if (process.argv.includes('--post')) {
      const dir = arg('--post');
      const sha = arg('--sha');
      // The judge job stopped before judging because the PR changed while the gate waited for CI.
      const skipped = skippedStatus(read(join(dir, 'skipped')));
      if (skipped) {
        postStatus(sha, skipped.state, skipped.description);
        process.stdout.write(`${skipped.state}: ${skipped.description}\n`);
        process.exit(0);
      }
      const verdict = parseVerdict(read(join(dir, 'verdict.json')));
      const local = process.argv.includes('--local');
      const started = local || existsSync(join(dir, 'started'));
      const fileMeta = parseJudgeMeta(read(join(dir, 'judge-meta.json')));
      const judgeAgent = optionalArg('--judge-agent');
      const meta: JudgeMeta | undefined = local
        ? {
            provider: fileMeta?.provider ?? null,
            weakerJudge: fileMeta?.weakerJudge ?? false,
            source: 'local',
            ...(judgeAgent ? { judgeAgent } : {}),
            ...(fileMeta?.model ? { model: fileMeta.model } : {}),
            attempts: fileMeta?.attempts ?? [],
          }
        : fileMeta;
      const runUrl = optionalArg('--run-url');
      const comment = commentFor(verdict, read(join(dir, 'verdict.md')), sha, runUrl, started, meta);
      // The status first: a comment that fails must not leave the commit pending forever.
      const { state, description } = statusFor(verdict, started, meta);
      postStatus(sha, state, description);
      process.stdout.write(`${state}: ${description}\n`);
      gh(['api', `repos/{owner}/{repo}/issues/${arg('--pr')}/comments`, '-F', 'body=@-'], comment);
    } else if (process.argv.includes('--status')) {
      const state = arg('--status') as StatusState;
      if (!['success', 'failure', 'error', 'pending'].includes(state)) throw new Error(`Unknown state ${state}.`);
      const description = arg('--description');
      const context = process.argv.includes('--context') ? arg('--context') : VERDICT_CONTEXT;
      postStatus(arg('--sha'), state, description, context);
      process.stdout.write(`${state}: ${description}\n`);
    } else {
      throw new Error('Pass --post or --status.');
    }
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}
