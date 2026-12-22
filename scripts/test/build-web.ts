// Global setup for Vitest and for the Player journeys: both test the built web app, so build it when
// there is no build yet or when a source changed since. A Claude Code cloud session starts from a
// snapshot up to two days old, whose build is older than the branch it checks out.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** What the web build reads: the app, the shared package it imports with its data, and the installed versions. */
const SOURCES = ['packages/web', 'packages/shared', 'data', 'package-lock.json'];

const modified = (path: string): number => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** Whether the build is missing or older than any source file git knows or would add (never its own output). */
export function buildIsStale(repo = root): boolean {
  const built = modified(join(repo, 'packages/web/dist/index.html'));
  if (!built) return true;
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...SOURCES], { cwd: repo, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return files.split('\0').some((f) => f !== '' && !/^packages\/(web|shared)\/test\//.test(f) && modified(join(repo, f)) > built);
}

export default function setup(): void {
  if (!buildIsStale()) return;
  // Vitest sets NODE_ENV=test, which would make a development build without the offline app shell
  // that the Player journeys rely on.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_ENV' && !k.startsWith('VITEST')));
  execFileSync('npm', ['run', 'build', '-w', '@chess-coach/web'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env });
}
