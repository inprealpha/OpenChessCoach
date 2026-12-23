import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

function absolute(value: string | undefined): string | undefined {
  return value && isAbsolute(value) ? value : undefined;
}

/** The owner's data folder, which holds the one SQLite file (ADR 0003).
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
