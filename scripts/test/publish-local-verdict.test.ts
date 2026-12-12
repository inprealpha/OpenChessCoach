import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { publish } from '../../.github/publish-local-verdict.ts';
import { commentFor } from '../verdict.ts';

const sha = 'b'.repeat(40);
const evidence = 'https://github.com/inprealpha/OpenChessCoach/pull/122#issuecomment-123';
const report = '### Evidence\n\nDesktop and phone checks passed.';
const body = `<!-- verdict sha=${sha} -->\n\n## Independent local Verdict · PASS+NOTES\n\n${report}`;
const comment = { html_url: evidence, author_association: 'OWNER', body };
const pr = {
  state: 'open', draft: false, base: { ref: 'main' },
  head: { repo: { full_name: 'inprealpha/OpenChessCoach' }, sha },
};
function mock(changes = {}, pull = {}, state = 'error') {
  return vi.fn((path: string, ...args: string[]) => {
    if (args.length) return {};
    if (path === 'issues/comments/123') return { ...comment, ...changes };
    if (path === 'pulls/122') return { ...pr, ...pull };
    if (path === `commits/${sha}/status`) return { statuses: [{ context: 'Verdict', state }] };
    throw new Error(path);
  });
}

it('publishes only the reviewed SHA and links the evidence for both local formats', () => {
  const generated = commentFor({ verdict: 'PASS', summary: 'OK' }, report, sha, undefined, true,
    { source: 'local', provider: null, weakerJudge: false, attempts: [], judgeAgent: 'Reviewer' });
  for (const [text, result] of [[body, 'PASS+NOTES'], [generated, 'PASS']] as const) {
    const api = mock({ body: text });
    publish(evidence, sha, result, api);
    expect(api).toHaveBeenCalledTimes(4);
    expect(api).toHaveBeenLastCalledWith(`statuses/${sha}`, '-f', 'context=Verdict', '-f', 'state=success',
      '-f', expect.stringContaining(result), '-f', `target_url=${evidence}`);
  }
});

it('fails closed before writing on invalid evidence, status or PR', () => {
  for (const api of [
    mock({ author_association: 'NONE' }), mock({ html_url: evidence + '4' }),
    mock({ body: body.replace(sha, 'a'.repeat(40)) }), mock({ body: body.replace(report, '') }),
    mock({ body: body.replace('PASS+NOTES', 'FAIL') }), mock({ body: body.replace('PASS+NOTES', 'PASS') }),
    mock({}, { state: 'closed' }), mock({}, { draft: true }), mock({}, { base: { ref: 'other' } }),
    mock({}, { head: { ...pr.head, sha: 'new' } }), mock({}, { head: { sha, repo: null } }),
    mock({}, { head: { sha, repo: { full_name: 'fork/project' } } }),
    ...['success', 'pending', 'failure'].map(state => mock({}, {}, state)),
  ]) {
    expect(() => publish(evidence, sha, 'PASS+NOTES', api)).toThrow();
    expect(api.mock.calls.every(args => args.length === 1)).toBe(true);
  }
});

it('rejects malformed dispatch inputs before any API call', () => {
  const api = mock();
  expect(() => publish(evidence.replace('inprealpha', 'other'), sha, 'PASS', api)).toThrow();
  expect(() => publish(evidence, 'main', 'PASS', api)).toThrow();
  expect(() => publish(evidence, sha, 'FAIL', api)).toThrow();
  expect(api).not.toHaveBeenCalled();
});

it('requires the owner on main and prevents reruns by other actors', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/publish-local-verdict.yml', import.meta.url), 'utf8');
  expect(workflow).toContain("github.ref == 'refs/heads/main'");
  expect(workflow).toContain('github.actor == github.repository_owner');
  expect(workflow).toContain('github.triggering_actor == github.repository_owner');
  expect(workflow).toContain("github.run_attempt == '1'");
  expect(workflow.match(/\w+: write/g)).toEqual(['statuses: write']);
});
