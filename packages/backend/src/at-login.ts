// Starting the app when its owner logs in to the desktop, for a phone that wants a game the evening
// after the desktop was off. It is the owner's choice, never a default. The file the system reads
// is the setting: nothing is saved elsewhere that could say something else.
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';

export interface AtLogin {
  on(): boolean;
  set(on: boolean): Promise<void>;
}

/** Without a browser window, and with the settings of the owner's terminal, as from the app's icon. */
const QUIETLY = ['--icon', '--no-open'];

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The LaunchAgent macOS starts. The app goes on after its launcher has ended, which launchd has to allow. */
function launchAgent(launcher: string, args: readonly string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>io.github.inprealpha.openchesscoach.login</string>
  <key>AssociatedBundleIdentifiers</key><string>io.github.inprealpha.openchesscoach</string>
  <key>ProgramArguments</key><array>${[launcher, ...args].map((a) => `<string>${xml(a)}</string>`).join('')}</array>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
  <key>ProcessType</key><string>Interactive</string>
</dict></plist>
`;
}

/** Quoted as the desktop entry format wants it: escaped inside the quotes, and once more in the file. */
const quoted = (text: string) => `"${text.replace(/[\\"`$]/g, '\\$&').replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`;

const autostart = (launcher: string, args: readonly string[]) =>
  `[Desktop Entry]\nType=Application\nName=OpenChessCoach\nExec=${[launcher, ...args].map(quoted).join(' ')}\nTerminal=false\n`;

/** Minimised, like the Start Menu's: Windows shows a console window for the moment the launcher runs. */
const SHORTCUT = `$ErrorActionPreference = 'Stop'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:OCC_FILE)
$s.TargetPath = $env:OCC_LAUNCHER; $s.Arguments = $env:OCC_ARGS; $s.WindowStyle = 7
$s.IconLocation = Join-Path $env:OCC_FOLDER 'icon.ico'; $s.WorkingDirectory = $env:OCC_FOLDER; $s.Description = 'OpenChessCoach'
$s.Save()`;

async function writeShortcut(file: string, launcher: string, args: readonly string[]): Promise<void> {
  const env = { ...process.env, OCC_FILE: file, OCC_LAUNCHER: launcher, OCC_FOLDER: dirname(launcher), OCC_ARGS: args.map((a) => `"${a}"`).join(' ') };
  await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SHORTCUT], { env, windowsHide: true, timeout: 30_000 });
}

/** Where this person's own login items are, for each system. None needs administrator rights. */
export function loginFile(system: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  const home = homedir();
  const folder = (value: string | undefined, usual: string) => (value && isAbsolute(value) ? value : usual);
  if (system === 'darwin') return join(home, 'Library', 'LaunchAgents', 'io.github.inprealpha.openchesscoach.login.plist');
  if (system === 'win32') return join(folder(env.APPDATA, join(home, 'AppData', 'Roaming')), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'OpenChessCoach.lnk');
  return join(folder(env.XDG_CONFIG_HOME, join(home, '.config')), 'autostart', 'openchesscoach.desktop');
}

/**
 * For the app the installers put here, which is the only one with a launcher that stays where it
 * is. `args` are what this copy was started with and the next one needs too, such as its port.
 */
export function atLogin(args: readonly string[] = [], system: NodeJS.Platform = process.platform): AtLogin | undefined {
  if (process.env.OPENCHESSCOACH_STANDALONE !== '1') return undefined;
  const launcher = resolve(dirname(process.execPath), '..', system === 'win32' ? 'openchesscoach.cmd' : 'openchesscoach');
  const file = loginFile(system);
  // Another install's file is not this app's to show or remove. A shortcut holds its folder as UTF-16.
  const own = system === 'win32' ? Buffer.from(dirname(launcher), 'utf16le')
    : Buffer.from(system === 'darwin' ? `<string>${xml(launcher)}</string>` : `Exec=${quoted(launcher)} `);
  const on = () => {
    try {
      return readFileSync(file).includes(own);
    } catch {
      return false;
    }
  };
  return {
    on,
    set: async (wanted) => {
      if (!wanted) {
        if (on()) rmSync(file, { force: true });
        return;
      }
      mkdirSync(dirname(file), { recursive: true });
      const all = [...QUIETLY, ...args];
      if (system === 'win32') await writeShortcut(file, launcher, all);
      else writeFileSync(file, system === 'darwin' ? launchAgent(launcher, all) : autostart(launcher, all));
    },
  };
}
