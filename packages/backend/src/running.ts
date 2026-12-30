// The copy of the app that is running on a data folder. It writes instance.json there, so that
// starting the app again opens it, an icon can start it without a terminal, and --stop can end it.
import childProcess, { spawn, type SpawnOptions } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { userInfo } from 'node:os';
import { join, resolve as absolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

/** Set for the copy that runs without a terminal: its output goes to a file, where no pairing code belongs. */
export const IN_BACKGROUND = 'OPENCHESSCOACH_BACKGROUND';

/** What tells one start of the app from another: `/api/health` says the id, and only instance.json has the stop key. */
export interface InstanceKeys {
  id: string;
  stopKey: string;
}

export interface Instance extends Partial<InstanceKeys> {
  pid: number;
  port: number;
  url: string;
  lanUrl: string;
  version: string;
  dataDir: string;
}

export function newInstanceKeys(): InstanceKeys {
  return { id: randomUUID(), stopKey: randomBytes(32).toString('base64url') };
}

export function sameKey(given: string | undefined, key: string): boolean {
  const a = Buffer.from(given ?? '');
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Readable by its owner only: whoever has the stop key can stop the app. */
export function writeInstance(instance: Instance): void {
  writeFileSync(join(instance.dataDir, 'instance.json'), JSON.stringify(instance, null, 2), { mode: 0o600 });
}

function readInstance(dataDir: string): Instance | undefined {
  try {
    const found = JSON.parse(readFileSync(join(dataDir, 'instance.json'), 'utf8')) as Instance;
    return typeof found.url === 'string' && typeof found.pid === 'number' ? found : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The copy running on this data folder now. The file outlives a crash or a restart of the desktop,
 * so the copy it names has to answer as itself. Versions before 0.6 have no id: for them it is
 * enough that their process is there and something answers as the app.
 */
export async function runningInstance(dataDir: string): Promise<Instance | undefined> {
  const found = readInstance(dataDir);
  if (!found) return undefined;
  try {
    const res = await fetch(`${found.url}/api/health`, { signal: AbortSignal.timeout(3_000) });
    const health = (await res.json()) as { ok?: boolean; instance?: string };
    if (!health.ok) return undefined;
    return (found.id ? health.instance === found.id : health.instance === undefined && alive(found.pid)) ? found : undefined;
  } catch {
    return undefined;
  }
}

/** Takes the lock on a data folder, and gives back what lets go of it. Undefined while another copy has it. */
function lockFolder(dataDir: string): (() => void) | undefined {
  mkdirSync(dataDir, { recursive: true });
  const lock = new DatabaseSync(join(dataDir, 'running.lock'));
  try {
    lock.exec('BEGIN EXCLUSIVE');
  } catch (err) {
    lock.close();
    // 5: another copy has it. Some network folders have no locks at all, and the app has to start there too.
    return (err as { errcode?: number }).errcode === 5 ? undefined : () => undefined;
  }
  return () => lock.close();
}

/**
 * Makes this copy the only one on its data folder, for as long as it runs. False while another copy
 * has it, also one that is still starting and has no instance.json yet: an icon clicked twice would
 * otherwise start two copies, and --stop ends only one. The system lets go of the lock when the
 * copy that holds it ends, however it ends.
 */
export function claimFolder(dataDir: string): boolean {
  const letGo = lockFolder(dataDir);
  if (letGo) process.once('exit', letGo);
  return letGo !== undefined;
}

/** Whether no copy has this data folder, not even one too busy to answer. */
function isFree(dataDir: string): boolean {
  if (!existsSync(dataDir)) return true;
  const letGo = lockFolder(dataDir);
  letGo?.();
  return letGo !== undefined;
}

/** Waits for the folder, or for the copy that has it to answer. Neither: that copy hangs. */
export async function claimOrFind(dataDir: string, waitMs = 60_000): Promise<'claimed' | Instance | undefined> {
  for (const end = Date.now() + waitMs; ; await new Promise((resolve) => setTimeout(resolve, 200))) {
    if (claimFolder(dataDir)) return 'claimed';
    const running = await runningInstance(dataDir);
    if (running || Date.now() > end) return running;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Ends that copy and waits until it is gone. False when it can't be ended from here, as with a version before 0.6. */
export async function stopInstance(instance: Instance, waitMs = 60_000): Promise<boolean> {
  if (!instance.stopKey) return false;
  const began = Date.now();
  for (let heard = false; Date.now() < began + waitMs; await new Promise((resolve) => setTimeout(resolve, 100))) {
    if (!alive(instance.pid)) return true;
    if (!heard) {
      // Asked again until it answers: a busy desktop can lose the question.
      const res = await fetch(`${instance.url}/api/stop`, { method: 'POST', headers: { authorization: `Bearer ${instance.stopKey}` }, signal: AbortSignal.timeout(3_000) }).catch(() => undefined);
      if (res && !res.ok) return false;
      heard = res !== undefined;
    }
    // In some containers nothing clears away a program that has ended, and it keeps its number.
    if (Date.now() > began + 5_000 && isFree(instance.dataDir) && !(await runningInstance(instance.dataDir))) return true;
  }
  return false;
}

/** Ends the copy on this data folder, also one that is slow to answer: the lock says whether there is one. */
export async function stopRunning(dataDir: string, waitMs = 60_000): Promise<'stopped' | 'none' | 'refused'> {
  for (const end = Date.now() + waitMs; ; await new Promise((resolve) => setTimeout(resolve, 200))) {
    const running = await runningInstance(dataDir);
    if (running) return (await stopInstance(running)) ? 'stopped' : 'refused';
    if (isFree(dataDir)) return 'none';
    if (Date.now() > end) return 'refused';
  }
}

/** The pairing code of a data folder another copy has open: read only, so a different version's data is never changed. */
export function pairingCodeOf(dataDir: string): string | undefined {
  try {
    const db = new DatabaseSync(join(dataDir, 'coach.sqlite'), { readOnly: true });
    try {
      return (db.prepare("SELECT value FROM meta WHERE key = 'pairing_code'").get() as { value: string } | undefined)?.value;
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

/** What an agent's own session leaves in the environment. The Coach would take itself for part of that session. */
const SESSION_ONLY = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SSE_PORT'];

export function withoutSession(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !SESSION_ONLY.includes(key)));
}

/**
 * The settings of the owner's terminal. An app icon starts with hardly any: without them the app
 * can't find a Claude Code or Codex that npm, nvm or Homebrew installed, nor an API key. Windows
 * gives every program the owner's settings already.
 */
export async function terminalEnv(env: NodeJS.ProcessEnv = process.env, waitMs = 5_000): Promise<NodeJS.ProcessEnv> {
  const login = env.SHELL ?? (process.platform === 'win32' ? undefined : userInfo().shell);
  if (!login) return env;
  const mark = `occ-${randomUUID()}`;
  const text = await new Promise<string>((resolve) => {
    // In a group of its own, so that whatever the owner's start-up files leave running ends with it.
    const shell = spawn(login, ['-ilc', `printf '%s\\0' ${mark}; env -0; printf '%s\\0' ${mark}`], { env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const done = () => {
      clearTimeout(timer);
      try {
        process.kill(-(shell.pid as number), 'SIGKILL');
      } catch {
        // It has ended by itself.
      }
      resolve(out);
    };
    const timer = setTimeout(done, waitMs);
    shell.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      out += chunk;
      if (out.split(`${mark}\0`).length > 2) done();
    });
    shell.on('error', done);
    shell.on('close', done);
  });
  const lines = (text.split(`${mark}\0`)[1] ?? '').split('\0').filter((line) => line.includes('='));
  const found = Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  return { ...found, ...env, ...(found.PATH ? { PATH: found.PATH } : {}) };
}

export interface BackgroundStart {
  dataDir: string;
  /** The start command's own arguments, for the copy without a terminal. */
  args: readonly string[];
  env: NodeJS.ProcessEnv;
  waitMs?: number;
}

/** Starts a copy that outlives this terminal, and waits until it answers. Its last words come back when it doesn't. */
export async function startInBackground({ dataDir: folder, args, env, waitMs = 60_000 }: BackgroundStart): Promise<{ instance: Instance } | { problem: string }> {
  const dataDir = absolute(folder);
  mkdirSync(dataDir, { recursive: true });
  const logFile = join(dataDir, 'app.log');
  const log = openSync(logFile, 'w', 0o600);
  const child = spawn(process.execPath, [...process.execArgv, process.argv[1] as string, ...args], {
    // Not the folder the command was typed in: Windows won't move or delete a folder a program is in.
    cwd: dataDir,
    env: { ...withoutSession(env), [IN_BACKGROUND]: '1' },
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  closeSync(log);
  let ended = false;
  child.on('exit', () => (ended = true));
  child.on('error', () => (ended = true));
  child.unref();
  for (const end = Date.now() + waitMs; Date.now() < end && !ended; ) {
    const instance = await runningInstance(dataDir);
    if (instance) return { instance };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  // It may have ended because another copy was quicker.
  const instance = await runningInstance(dataDir);
  if (instance) return { instance };
  if (!ended && child.pid) process.kill(child.pid);
  const words = readFileSync(logFile, 'utf8').trim();
  return { problem: words || `OpenChessCoach did not answer within ${waitMs / 1000} seconds.` };
}

/** Without a terminal, Windows opens a console window for each program started, unless told not to. Codex's own launcher doesn't. */
export function hideConsoles(): void {
  const { spawn: start } = childProcess;
  childProcess.spawn = ((command: string, ...rest: unknown[]) => {
    const args = Array.isArray(rest[0]) ? (rest.shift() as string[]) : [];
    return start(command, args, { ...(rest[0] as SpawnOptions), windowsHide: true });
  }) as typeof start;
  syncBuiltinESMExports();
}

/** A page that says why the app didn't start, for an icon: it has no terminal to say it in. */
export function problemPage(dataDir: string, problem: string): string {
  mkdirSync(dataDir, { recursive: true });
  const text = problem.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const file = join(dataDir, 'start-problem.html');
  writeFileSync(
    file,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>OpenChessCoach didn’t start</title>
<style>:root{color-scheme:light dark}body{font:1rem/1.5 system-ui;max-width:40rem;margin:12vh auto;padding:0 1.25rem}pre{white-space:pre-wrap;font:inherit}</style>
<h1>OpenChessCoach didn’t start</h1><pre>${text}</pre><p>Your games are safe. Open the app again once this is put right.</p></html>\n`,
    { mode: 0o600 },
  );
  return pathToFileURL(file).href;
}
