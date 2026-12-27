// Finds the Codex CLI and checks local Codex credentials before starting the Coach.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { ListedModel } from './coach/similar-models.ts';
import { installDirs } from './claude-check.ts';

export type CodexCheckResult =
  | { ok: true; path: string; authSource: 'env' | 'codex-auth' }
  | { ok: false; code: 'missing-cli' | 'not-logged-in'; message: string; path?: string };

export interface CodexCheckDeps {
  findCli?: () => string | undefined;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  fileExists?: (path: string) => boolean;
  readFile?: (path: string) => string;
}

/** The models Codex shows in its own menu. An older Codex can't list them. */
export async function listCodexModels(path = 'codex'): Promise<ListedModel[]> {
  const { stdout } = await promisify(execFile)(path, ['debug', 'models'], { timeout: 15_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  const { models } = JSON.parse(stdout) as { models: { slug: string; visibility?: string }[] };
  return models.filter((m) => m.visibility === 'list').map((m) => ({ id: m.slug }));
}

/**
 * The names of the MCP servers the owner's Codex would start in the folder `cwd`: a project can add its own.
 * Plugins' are left out, as the Coach has plugins off.
 */
export async function listCodexServers(path = 'codex', cwd?: string, signal?: AbortSignal): Promise<string[]> {
  const { stdout } = await promisify(execFile)(path, ['mcp', 'list', '--json', '--disable', 'plugins'], { timeout: 15_000, windowsHide: true, ...(cwd ? { cwd } : {}), ...(signal ? { signal } : {}) });
  return (JSON.parse(stdout) as { name: string }[]).map((s) => s.name);
}

export const CODEX_LOGIN_FIX = 'Run `codex login` in a terminal to sign in with your ChatGPT subscription, or set `OPENAI_API_KEY`.';

const CODEX_INSTALL_FIX =
  'The Codex command-line program is not installed on the desktop. Install it from https://developers.openai.com/codex/cli/, open a new terminal, run `codex login`, then start the app again.';

/**
 * The owner's own Codex: on the PATH, where installers put commands when the terminal's PATH doesn't
 * have them yet, or inside the Codex app on a Mac. The app brings no copy, which would add 400 MB.
 */
export function findCodex(
  dirs: readonly string[] = [...(process.env.PATH ?? '').split(delimiter), ...installDirs(), '/Applications/Codex.app/Contents/Resources'].filter(Boolean),
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  for (const dir of dirs) {
    const found = platform === 'win32' ? [join(dir, 'codex.exe'), npmCodexExe(dir)] : [join(dir, 'codex')];
    const path = found.find((file) => file && existsSync(file));
    if (path) return path;
  }
  return undefined;
}

/** On Windows npm's `codex` is a script that Node can't start directly, so this finds the program behind it. */
function npmCodexExe(dir: string): string | undefined {
  const [pkg, triple] = process.arch === 'arm64' ? ['codex-win32-arm64', 'aarch64-pc-windows-msvc'] : ['codex-win32-x64', 'x86_64-pc-windows-msvc'];
  try {
    const native = createRequire(join(dir, 'node_modules', '@openai', 'codex', 'package.json')).resolve(`@openai/${pkg}/package.json`);
    return join(dirname(native), 'vendor', triple, 'bin', 'codex.exe');
  } catch {
    return undefined;
  }
}

/**
 * Checks whether `~/.codex/auth.json` (or `$CODEX_HOME/auth.json`) holds non-empty credentials.
 * Never returns or logs any token value.
 */
function hasStoredCodexAuth(deps: Required<Pick<CodexCheckDeps, 'env' | 'homeDir' | 'fileExists' | 'readFile'>>): boolean {
  const codexHome = deps.env.CODEX_HOME?.trim() || join(deps.homeDir, '.codex');
  const authPath = join(codexHome, 'auth.json');
  if (!deps.fileExists(authPath)) return false;
  try {
    const parsed = JSON.parse(deps.readFile(authPath)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return false;
    if (typeof parsed.OPENAI_API_KEY === 'string' && parsed.OPENAI_API_KEY.trim().length > 0) return true;
    const tokens = parsed.tokens as Record<string, unknown> | undefined;
    if (tokens && typeof tokens === 'object') {
      if (typeof tokens.access_token === 'string' && tokens.access_token.trim().length > 0) return true;
      if (typeof tokens.refresh_token === 'string' && tokens.refresh_token.trim().length > 0) return true;
      if (typeof tokens.id_token === 'string' && tokens.id_token.trim().length > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Whether the owner's Codex is installed and has a login or an API key. No key or token is returned or logged. */
export async function checkCodex(deps: CodexCheckDeps = {}): Promise<CodexCheckResult> {
  const env = deps.env ?? process.env;
  const homeDir = deps.homeDir ?? homedir();
  const fileExists = deps.fileExists ?? existsSync;
  const readFile = deps.readFile ?? ((p: string) => readFileSync(p, 'utf8'));
  const path = (deps.findCli ?? findCodex)();
  if (!path) return { ok: false, code: 'missing-cli', message: CODEX_INSTALL_FIX };
  if (env.CODEX_API_KEY?.trim() || env.OPENAI_API_KEY?.trim()) return { ok: true, path, authSource: 'env' };
  if (hasStoredCodexAuth({ env, homeDir, fileExists, readFile })) return { ok: true, path, authSource: 'codex-auth' };
  return { ok: false, code: 'not-logged-in', path, message: `Codex is not logged in on the desktop. ${CODEX_LOGIN_FIX}` };
}

/** True when a Codex error message indicates missing, expired, or rejected authentication. */
export function isCodexAuthError(message: string): boolean {
  return /\b(401|403|unauthorized|unauthenticated|invalid[_\s-]?api[_\s-]?key|not logged in|login required|token expired|authentication failed|auth(?:entication)? error|sign in)\b/i.test(
    message,
  );
}

/** True when a Codex error message indicates a ChatGPT / OpenAI rate or usage limit. */
export function isCodexLimitError(message: string): boolean {
  return /\b(429|rate[_\s-]?limit|usage[_\s-]?limit|quota exceeded|too many requests|limit reached|insufficient_quota)\b/i.test(
    message,
  );
}
