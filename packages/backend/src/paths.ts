import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

function absolute(value: string | undefined): string | undefined {
  return value && isAbsolute(value) ? value : undefined;
}

/** The owner's data folder, which holds the one SQLite file.
 * An empty or relative environment setting must never make saves depend on the launch folder.
 * An explicit --data-dir still supports a relative path.
 */
export function defaultDataDir(): string {
  const custom = absolute(process.env.CHESS_COACH_DATA_DIR);
  if (custom) return custom;
  const home = homedir();
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', 'ai-chess-coach');
  if (process.platform === 'win32') return join(absolute(process.env.APPDATA) ?? join(home, 'AppData', 'Roaming'), 'ai-chess-coach');
  return join(absolute(process.env.XDG_DATA_HOME) ?? join(home, '.local', 'share'), 'ai-chess-coach');
}

/**
 * Where a Coach's own program works. OpenCode, Pi and Codex read settings from the folder they start in and from those
 * above it, and such settings can run commands. On Linux every account of the computer can write to the temporary folder.
 */
export function coachFolder(): string {
  const dir = join(defaultDataDir(), 'coach');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
