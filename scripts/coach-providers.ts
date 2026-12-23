// Which Coach backend the real-Coach check can use on this machine, and when it moves on to the next.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { COACH_PROVIDERS, type CoachProvider } from '@chess-coach/shared/protocol';

/** Default real-Coach check order: Codex first, then Claude, then Pi, then free OpenCode last. */
export const DEFAULT_COACH_CHECK_ORDER: readonly CoachProvider[] = ['codex', 'claude', 'pi', 'opencode'];

/**
 * Zero-Data-Retention (ZDR) free OpenCode Zen models allowed for the check without a login.
 * Non-ZDR free models (such as `opencode/big-pickle`) are intentionally excluded so code and
 * prompts are never sent to a free model that retains data.
 */
export const ZDR_FREE_OPENCODE_MODELS = [
  'opencode/deepseek-v4.1-flash-free',
  'opencode/hy4-flash-free',
  'opencode/longcat-2.5-free',
] as const;

/**
 * Resolves the ordered list of allowed Zero-Data-Retention free OpenCode models.
 * Set `OPENCODE_ZDR_FREE_MODELS` to override the comma-separated allowlist, or `none` to disable
 * unauthenticated free OpenCode fallback entirely.
 */
export function resolveZdrFreeOpenCodeModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const trimmed = env.OPENCODE_ZDR_FREE_MODELS?.trim();
  if (!trimmed) return [...ZDR_FREE_OPENCODE_MODELS];
  if (trimmed.toLowerCase() === 'none') return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of trimmed.split(',')) {
    const model = part.trim();
    if (!model || seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}

/** True when `model` is in the active Zero-Data-Retention free OpenCode allowlist. */
export function isZdrFreeOpenCodeModel(model: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const normalized = model.trim();
  if (!normalized) return false;
  return resolveZdrFreeOpenCodeModels(env).includes(normalized);
}

/** The backends `--provider auto` tries, in order. `COACH_CHECK_PROVIDER` overrides it with a comma-separated list. */
export function resolveProviderOrder(env: NodeJS.ProcessEnv = process.env): CoachProvider[] {
  const names = (env.COACH_CHECK_PROVIDER ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  const unknown = names.find((name) => !(COACH_PROVIDERS as readonly string[]).includes(name));
  if (unknown) throw new Error(`Unknown Coach backend "${unknown}". Expected one of: ${COACH_PROVIDERS.join(', ')}.`);
  return names.length ? ([...new Set(names)] as CoachProvider[]) : [...DEFAULT_COACH_CHECK_ORDER];
}

export interface CredentialStatus {
  configured: boolean;
  source?: string;
}

function codexAuthPath(env: NodeJS.ProcessEnv, homeDir: string): string {
  const codexHome = env.CODEX_HOME?.trim() || join(homeDir, '.codex');
  return join(codexHome, 'auth.json');
}

function hasLocalOpenCodeAuth(
  env: NodeJS.ProcessEnv,
  homeDir: string,
  fileExists: (path: string) => boolean,
): boolean {
  if (env.GITHUB_ACTIONS) return false;
  const dirs = [
    env.XDG_DATA_HOME?.trim() ? join(env.XDG_DATA_HOME.trim(), 'opencode') : undefined,
    env.APPDATA?.trim() ? join(env.APPDATA.trim(), 'opencode') : undefined,
    join(homeDir, '.local', 'share', 'opencode'),
  ].filter((d): d is string => Boolean(d));
  for (const dir of dirs) {
    const authPath = join(dir, 'auth.json');
    if (!fileExists(authPath)) continue;
    if (fileExists !== existsSync) return true;
    try {
      const parsed = JSON.parse(readFileSync(authPath, 'utf8')) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
        return true;
      }
    } catch {
      // Empty or malformed auth.json does not hold a usable saved login.
    }
  }
  return false;
}

/** Checks whether a provider has credentials configured in env vars (or local auth files). */
export function hasProviderCredentials(
  provider: CoachProvider,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = homedir(),
  fileExists: (path: string) => boolean = existsSync,
): CredentialStatus {
  if (provider === 'codex') {
    if (env.CODEX_API_KEY?.trim()) return { configured: true, source: 'CODEX_API_KEY' };
    if (env.OPENAI_API_KEY?.trim()) return { configured: true, source: 'OPENAI_API_KEY' };
    if (fileExists(codexAuthPath(env, homeDir))) return { configured: true, source: 'codex-auth-file' };
    return { configured: false };
  }
  if (provider === 'claude') {
    if (env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) return { configured: true, source: 'CLAUDE_CODE_OAUTH_TOKEN' };
    if (env.ANTHROPIC_API_KEY?.trim()) return { configured: true, source: 'ANTHROPIC_API_KEY' };
    if (!env.GITHUB_ACTIONS && fileExists(join(homeDir, '.claude'))) {
      return { configured: true, source: 'claude-desktop-login' };
    }
    return { configured: false };
  }
  if (provider === 'pi') {
    const piKeys = [
      'PI_AUTH_JSON',
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'GEMINI_API_KEY',
      'OPENROUTER_API_KEY',
      'GROQ_API_KEY',
      'XAI_API_KEY',
      'DEEPSEEK_API_KEY',
    ] as const;
    for (const key of piKeys) {
      if (env[key]?.trim()) return { configured: true, source: key };
    }
    if (fileExists(join(homeDir, '.pi', 'agent', 'auth.json'))) return { configured: true, source: 'pi-auth-file' };
    return { configured: false };
  }
  // OpenCode ships with free Zen models out of the box, so it is always available as a last-resort fallback.
  if (env.OPENCODE_API_KEY?.trim()) return { configured: true, source: 'OPENCODE_API_KEY' };
  if (env.OPENCODE_ZEN_API_KEY?.trim()) return { configured: true, source: 'OPENCODE_ZEN_API_KEY' };
  if (hasLocalOpenCodeAuth(env, homeDir, fileExists)) return { configured: true, source: 'opencode-auth-file' };
  return { configured: true, source: 'opencode-free' };
}

/** True when OpenCode has no key and no saved login, so it runs on a free, weaker model. */
export function isFreeOpenCode(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = homedir(),
  fileExists: (path: string) => boolean = existsSync,
): boolean {
  if (env.OPENCODE_API_KEY?.trim() || env.OPENCODE_ZEN_API_KEY?.trim()) return false;
  if (hasLocalOpenCodeAuth(env, homeDir, fileExists)) return false;
  return true;
}

/**
 * Returns an env copy that forwards OPENCODE_ZEN_API_KEY as OPENCODE_API_KEY when OPENCODE_API_KEY
 * is unset, since the OpenCode CLI reads OPENCODE_API_KEY.
 */
export function withOpenCodeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (!env.OPENCODE_API_KEY?.trim() && env.OPENCODE_ZEN_API_KEY?.trim()) {
    return { ...env, OPENCODE_API_KEY: env.OPENCODE_ZEN_API_KEY };
  }
  return env;
}

export type ProviderFailureKind = 'auth' | 'quota' | 'missing-cli' | 'other';

const AUTH_ERROR_RE =
  /\b(401|403|unauthorized|unauthenticated|invalid[_\s-]?api[_\s-]?key|authentication[_\s-]?error|authentication failed|auth(?:entication)? error|not logged in|login required|token expired|expired token|oauth.*(?:expired|invalid|revoked)|refresh[_\s-]?token.*(?:expired|invalid|revoked)|providerautherror|no api key|missing api key|invalid x-api-key|please run.*login)\b/i;

const QUOTA_ERROR_RE =
  /\b(429|529|rate[_\s-]?limit|usage[_\s-]?limit|quota[_\s-]?(?:exceeded|exhausted)|too many requests|limit reached|insufficient[_\s_]?quota|credit balance is too low|billing|spending limit|free[._\s-]?limit|freeusagelimiterror|overloaded[_\s-]?error|exceeded your current quota|plan.*expired|subscription.*(?:expired|ended|inactive))\b/i;

const MISSING_CLI_RE = /\b(enoent|command not found|not installed|executable not found|spawn .* enoent)\b/i;

/** Classifies a provider error message so the check can move on to the next backend. */
export function classifyProviderFailure(output: string): ProviderFailureKind {
  if (MISSING_CLI_RE.test(output)) return 'missing-cli';
  if (AUTH_ERROR_RE.test(output)) return 'auth';
  if (QUOTA_ERROR_RE.test(output)) return 'quota';
  return 'other';
}

/**
 * True when a failure comes from provider availability (missing CLI, expired/invalid login,
 * billing, quota, or rate limit) rather than a real product or Coach defect.
 */
export function isRetryableProviderFailure(output: string): boolean {
  return classifyProviderFailure(output) !== 'other';
}
