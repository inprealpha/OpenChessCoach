// Trusted main only. The owner attests to independence and quality. Treat all PR data as inert.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = 'inprealpha/OpenChessCoach';

function api(path: string, ...args: string[]) {
  return JSON.parse(execFileSync('gh', ['api', `repos/${repo}/${path}`, ...args], { encoding: 'utf8' }));
}

export function publish(evidence: string, sha: string, result: string, request = api): void {
  const link = /^https:\/\/github\.com\/inprealpha\/OpenChessCoach\/pull\/([1-9]\d*)#issuecomment-([1-9]\d*)$/.exec(evidence);
  if (!link || !/^[0-9a-f]{40}$/.test(sha) || !['PASS', 'PASS+NOTES'].includes(result)) {
    throw new Error('Supply a PR comment link, full SHA and passing result.');
  }
  const [, number, id] = link;
  const comment = request(`issues/comments/${id}`);
  if (comment.html_url !== evidence || !['OWNER', 'MEMBER', 'COLLABORATOR'].includes(comment.author_association)) {
    throw new Error('Expected a trusted comment on this PR.');
  }
  const body = comment.body.replaceAll('\r\n', '\n');
  const [marker, heading] = body.split('\n\n');
  // Accept both scripts/verdict.ts --local and the independent comment format used on #122.
  const local = heading === `## Independent local Verdict · ${result}` ||
    (heading === `## Verdict: ${result}` && body.includes('> **Local independent fallback:**'));
  if (marker !== `<!-- verdict sha=${sha} -->` || !local || !/^### Evidence\n\s*\S/m.test(body)) {
    throw new Error('The local Verdict must match the SHA and result and include evidence.');
  }

  const status = request(`commits/${sha}/status`);
  if (status.statuses.find((s: { context: string }) => s.context === 'Verdict')?.state !== 'error') {
    throw new Error('Only a Verdict in the error state can be recovered.');
  }
  const pr = request(`pulls/${number}`);
  if (pr.state !== 'open' || pr.draft !== false || pr.base.ref !== 'main' ||
      pr.head.repo?.full_name !== repo || pr.head.sha !== sha) {
    throw new Error('Expected an open, ready, same-repository PR to main at the reviewed SHA.');
  }
  // Always target the reviewed SHA, even if someone pushes during the request.
  request(`statuses/${sha}`, '-f', 'context=Verdict', '-f', 'state=success',
    '-f', `description=${result}: Owner verified independent local evidence for PR #${number}`,
    '-f', `target_url=${evidence}`);
  console.log(`Published ${result} for #${number} at ${sha}. Evidence: ${evidence}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  publish(process.env.EVIDENCE ?? '', process.env.REVIEWED_SHA ?? '', process.env.RESULT ?? '');
}
