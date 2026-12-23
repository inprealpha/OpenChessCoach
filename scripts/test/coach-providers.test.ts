// The real-Coach check's choice of backend: which it can use, when it moves on, and which free models it may ask.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyProviderFailure,
  DEFAULT_COACH_CHECK_ORDER,
  hasProviderCredentials,
  isFreeOpenCode,
  isRetryableProviderFailure,
  isZdrFreeOpenCodeModel,
  resolveProviderOrder,
  resolveZdrFreeOpenCodeModels,
  ZDR_FREE_OPENCODE_MODELS,
} from '../coach-providers.ts';
import { parseRealCoachArgs, resolveOpenCodeModelsToTry, runWithFallback, summarize } from '../real-coach-check.ts';

describe('Coach backends for the real-Coach check', () => {
  it('tries Codex, Claude, Pi and free OpenCode in that order, unless COACH_CHECK_PROVIDER says otherwise', () => {
    expect(resolveProviderOrder({})).toEqual(DEFAULT_COACH_CHECK_ORDER);
    expect(resolveProviderOrder({ COACH_CHECK_PROVIDER: 'pi, opencode,pi' })).toEqual(['pi', 'opencode']);
    expect(() => resolveProviderOrder({ COACH_CHECK_PROVIDER: 'bogus' })).toThrow(/Unknown Coach backend "bogus"/);
  });

  it('detects configured credentials and tells free OpenCode from a paid key', () => {
    expect(hasProviderCredentials('codex', {}, '/nonexistent', () => false)).toEqual({ configured: false });
    expect(hasProviderCredentials('codex', { OPENAI_API_KEY: 'sk-test-1234567890' }, '/nonexistent', () => false)).toEqual({
      configured: true,
      source: 'OPENAI_API_KEY',
    });
    expect(hasProviderCredentials('claude', { ANTHROPIC_API_KEY: 'sk-ant-1234567890' }, '/nonexistent', () => false)).toEqual({
      configured: true,
      source: 'ANTHROPIC_API_KEY',
    });
    expect(hasProviderCredentials('opencode', {}, '/nonexistent', () => false)).toEqual({
      configured: true,
      source: 'opencode-free',
    });
    expect(isFreeOpenCode({})).toBe(true);
    expect(isFreeOpenCode({ OPENAI_API_KEY: 'sk-expired' })).toBe(true);
    expect(isFreeOpenCode({ OPENCODE_API_KEY: 'oc-paid-key' })).toBe(false);
  });

  it('classifies auth, quota, and missing-CLI failures as retryable, but not normal failures', () => {
    expect(classifyProviderFailure('HTTP 401 Unauthorized: invalid api key')).toBe('auth');
    expect(classifyProviderFailure('Error: Your credit balance is too low (429)')).toBe('quota');
    expect(classifyProviderFailure('spawn codex ENOENT')).toBe('missing-cli');
    expect(classifyProviderFailure('Test assertion failed: expected PASS')).toBe('other');
    expect(isRetryableProviderFailure('OAuth token expired')).toBe(true);
    expect(isRetryableProviderFailure('The toggle does nothing.')).toBe(false);
  });
});

describe('real-Coach --provider auto fallback', () => {
  it('parses --provider auto and stamps provider tags into status descriptions', () => {
    expect(parseRealCoachArgs(['--provider', 'auto'])).toEqual({ fake: false, post: false, provider: 'auto', model: 'default' });
    expect(summarize([{ job: 'why', words: 20, maxWords: 150, problems: [], warnings: [] }], 'codex')).toEqual({
      ok: true,
      description: '[codex] 1 Coach call passed the structural checks',
    });
  });

  it('falls back on provider auth errors but stops immediately on structural Coach failures', async () => {
    const tried: string[] = [];
    const verdict = await runWithFallback(
      ['codex', 'claude', 'opencode'],
      async (provider) => {
        tried.push(provider);
        if (provider === 'codex') throw new Error('401 Unauthorized: token expired');
        return { ok: false, sha: 'abc', provider, calls: [], description: '[claude] 1 of 2 Coach calls failed: illegal move' };
      },
      () => true,
    );
    expect(tried).toEqual(['codex', 'claude']);
    expect(verdict.ok).toBe(false);
    expect(verdict.provider).toBe('claude');
  });

  it('falls back when a Coach client throws a structured coach-unavailable error', async () => {
    const tried: string[] = [];
    const verdict = await runWithFallback(
      ['claude', 'opencode'],
      async (provider) => {
        tried.push(provider);
        if (provider === 'claude') {
          const err = Object.assign(new Error('Account on hold'), { code: 'coach-unavailable' });
          throw err;
        }
        return { ok: true, sha: 'abc', provider, calls: [], description: '[opencode] ok' };
      },
      () => true,
    );
    expect(tried).toEqual(['claude', 'opencode']);
    expect(verdict.ok).toBe(true);
    expect(verdict.provider).toBe('opencode');
  });
});

describe('local Claude desktop login', () => {
  it('detects ~/.claude login locally but skips it inside GitHub Actions', () => {
    const fakeExists = (p: string) => p.endsWith('/.claude');
    expect(hasProviderCredentials('claude', {}, '/home/dev', fakeExists)).toEqual({
      configured: true,
      source: 'claude-desktop-login',
    });
    expect(hasProviderCredentials('claude', { GITHUB_ACTIONS: 'true' }, '/home/dev', fakeExists)).toEqual({
      configured: false,
    });
  });

  it('pins free OpenCode strictly to Zero-Data-Retention models and rejects non-ZDR models', async () => {
    expect(resolveZdrFreeOpenCodeModels({})).toEqual([...ZDR_FREE_OPENCODE_MODELS]);
    expect(resolveZdrFreeOpenCodeModels({ OPENCODE_ZDR_FREE_MODELS: '' })).toEqual([...ZDR_FREE_OPENCODE_MODELS]);
    expect(isZdrFreeOpenCodeModel('opencode/deepseek-v4.1-flash-free', {})).toBe(true);
    expect(isZdrFreeOpenCodeModel('opencode/big-pickle', {})).toBe(false);
    expect(resolveZdrFreeOpenCodeModels({ OPENCODE_ZDR_FREE_MODELS: 'none' })).toEqual([]);

    // real Coach free OpenCode uses ZDR allowlist by default and rejects non-ZDR explicit models.
    expect(resolveOpenCodeModelsToTry('default', {})).toEqual([...ZDR_FREE_OPENCODE_MODELS]);
    expect(() => resolveOpenCodeModelsToTry('opencode/big-pickle', {})).toThrow(/Zero-Data-Retention/i);
    // Paid OpenCode keys and saved local OpenCode logins bypass the free ZDR allowlist restriction.
    expect(resolveOpenCodeModelsToTry('opencode/big-pickle', { OPENCODE_API_KEY: 'paid-key' })).toEqual([
      'opencode/big-pickle',
    ]);
    expect(
      resolveOpenCodeModelsToTry('anthropic/claude-haiku-4-5', {}, '/home/dev', (p) =>
        p.endsWith('/.local/share/opencode/auth.json'),
      ),
    ).toEqual(['anthropic/claude-haiku-4-5']);
    const emptyAuthHome = mkdtempSync(join(tmpdir(), 'opencode-empty-auth-'));
    mkdirSync(join(emptyAuthHome, '.local', 'share', 'opencode'), { recursive: true });
    writeFileSync(join(emptyAuthHome, '.local', 'share', 'opencode', 'auth.json'), '{}', 'utf8');
    expect(isFreeOpenCode({}, emptyAuthHome)).toBe(true);
    expect(() =>
      resolveOpenCodeModelsToTry('opencode/big-pickle', { OPENCODE_ZDR_FREE_MODELS: 'none' }, emptyAuthHome),
    ).toThrow(/Zero-Data-Retention/i);
    expect(() =>
      resolveOpenCodeModelsToTry(
        'anthropic/claude-haiku-4-5',
        { GITHUB_ACTIONS: 'true' },
        '/home/dev',
        (p) => p.endsWith('/.local/share/opencode/auth.json'),
      ),
    ).toThrow(/Zero-Data-Retention/i);
    rmSync(emptyAuthHome, { recursive: true, force: true });
  });
});
