import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSetup, currentTarget, parseShasums, posixLauncher, resolveTargets, sha256File, TARGETS, windowsLauncher } from '../build-standalone.ts';

const REPO = resolve(import.meta.dirname, '..', '..');

describe('build-standalone helpers', () => {
  it('resolves current, all, and explicit targets', () => {
    expect(resolveTargets('all').map((t) => t.id)).toEqual(TARGETS.map((t) => t.id));
    expect(resolveTargets('win-x64,darwin-arm64').map((t) => t.id)).toEqual(['win-x64', 'darwin-arm64']);
    expect(() => resolveTargets('plan9-mips')).toThrow(/Unknown target/);
    expect(currentTarget('win32', 'x64').id).toBe('win-x64');
    expect(currentTarget('win32', 'arm64').id).toBe('win-arm64');
    expect(currentTarget('darwin', 'arm64').id).toBe('darwin-arm64');
    expect(currentTarget('linux', 'x64').id).toBe('linux-x64');
  });

  it('parses standard and BSD-style SHASUMS256 lines', () => {
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const map = parseShasums(`${hashA}  node-v22.19.0-linux-x64.tar.gz\n${hashB} *node-v22.19.0-win-x64.zip\n`);
    expect(map.get('node-v22.19.0-linux-x64.tar.gz')).toBe(hashA);
    expect(map.get('node-v22.19.0-win-x64.zip')).toBe(hashB);
  });

  it('installs from source without the copies of Claude Code and Codex the app never starts', () => {
    const { packages } = JSON.parse(readFileSync(new URL('../../package-lock.json', import.meta.url), 'utf8')) as { packages: Record<string, unknown> };
    // A new system in either SDK needs its line under "overrides" in package.json.
    expect(Object.keys(packages).filter((p) => /\/(claude-agent-sdk-|codex(-(darwin|linux|win32)|$))/.test(p))).toEqual([]);
  });

  it.skipIf(spawnSync('makensis', ['-VERSION']).error)('makes the same Windows setup file every time, so that Windows can get to know it', async () => {
    const work = mkdtempSync(join(tmpdir(), 'occ-setup-'));
    try {
      const made = [];
      for (const name of ['first.exe', 'second.exe']) {
        expect(buildSetup(join(work, name), work)).toBe(true);
        made.push(sha256File(join(work, name)));
        await new Promise((next) => setTimeout(next, 1100)); // A time in the file counts seconds.
      }
      expect(made[1]).toBe(made[0]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('generates launchers that set OPENCHESSCOACH_STANDALONE=1 and run the bundled Node runtime', () => {
    const sh = posixLauncher();
    expect(sh).toContain('OPENCHESSCOACH_STANDALONE=1');
    expect(sh).toContain('exec "$DIR/runtime/node" "$DIR/app/dist/cli.js" "$@"');

    const cmd = windowsLauncher();
    expect(cmd).toContain('OPENCHESSCOACH_STANDALONE=1');
    expect(cmd).toContain('"%DIR%runtime\\node.exe" "%DIR%app\\dist\\cli.js" %*');
    expect(cmd).toContain('\r\n');
  });

  it('installers verify SHA256SUMS.txt and support uninstall', () => {
    const ps1 = readFileSync(resolve(REPO, 'scripts', 'install.ps1'), 'utf8');
    expect(ps1).toContain('SHA256SUMS.txt');
    expect(ps1).toContain('Checksum mismatch');
    expect(ps1).toContain('[switch]$Uninstall');

    const sh = readFileSync(resolve(REPO, 'scripts', 'install.sh'), 'utf8');
    expect(sh).toContain('SHA256SUMS.txt');
    expect(sh).toContain('--uninstall');
    expect(sh).toContain('musl');
  });

  it.skipIf(process.platform === 'win32')('install.sh puts the launcher on fish’s PATH in config.fish, once, and leaves ~/.profile alone', () => {
    const work = mkdtempSync(join(tmpdir(), 'occ-install-fish-'));
    try {
      const stage = join(work, 'stage', 'openchesscoach');
      mkdirSync(stage, { recursive: true });
      mkdirSync(join(stage, 'app'));
      writeFileSync(join(stage, 'app', 'package.json'), '{"name":"openchesscoach","version":"0.6.0"}');
      writeFileSync(join(stage, 'openchesscoach'), '#!/bin/sh\necho OpenChessCoach 0.6.0\n');
      chmodSync(join(stage, 'openchesscoach'), 0o755);
      const archive = join(work, 'occ.tar.gz');
      execFileSync('tar', ['-czf', archive, '-C', join(work, 'stage'), 'openchesscoach'], { stdio: 'pipe' });
      const install = (args: string[], env: Record<string, string>) =>
        execFileSync('bash', [resolve(REPO, 'scripts', 'install.sh'), '--archive', archive, ...args], {
          env: { SHELL: '/usr/bin/fish', PATH: '/usr/bin:/bin:/usr/sbin:/sbin', ...env } as unknown as NodeJS.ProcessEnv,
          stdio: 'pipe',
        });

      const home = join(work, 'home');
      mkdirSync(home);
      install([], { HOME: home });
      install([], { HOME: home });
      const config = readFileSync(join(home, '.config', 'fish', 'config.fish'), 'utf8');
      expect(config.split('fish_add_path -p "$HOME/.local/bin"')).toHaveLength(2);
      expect(config).not.toContain('export');
      expect(existsSync(join(home, '.profile'))).toBe(false);

      const elsewhere = ['--install-dir', join(work, 'app'), '--bin-dir', join(work, 'a player’s "$bin"')];
      install(elsewhere, { HOME: home, XDG_CONFIG_HOME: join(work, 'config') });
      const custom = join(work, 'config', 'fish', 'config.fish');
      expect(readFileSync(custom, 'utf8')).toContain(`fish_add_path -p '${join(work, 'a player’s "$bin"')}'`);
      install(['--uninstall', ...elsewhere], { HOME: home, XDG_CONFIG_HOME: join(work, 'config') });
      expect(readFileSync(custom, 'utf8')).not.toContain('fish_add_path');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform === 'win32')('install.sh updates the login profile for bash on macOS and .bashrc on Linux', () => {
    const work = mkdtempSync(join(tmpdir(), 'occ-install-rc-'));
    try {
      const stage = join(work, 'stage', 'openchesscoach');
      mkdirSync(stage, { recursive: true });
      const bin = join(stage, 'openchesscoach');
      mkdirSync(join(stage, 'app'));
      writeFileSync(join(stage, 'app', 'package.json'), '{"name":"openchesscoach","version":"0.6.0"}');
      writeFileSync(bin, '#!/bin/sh\necho OpenChessCoach 0.6.0\n');
      chmodSync(bin, 0o755);
      const archive = join(work, 'occ.tar.gz');
      execFileSync('tar', ['-czf', archive, '-C', join(work, 'stage'), 'openchesscoach'], { stdio: 'pipe' });

      const runInstall = (home: string) =>
        execFileSync('bash', [resolve(REPO, 'scripts', 'install.sh'), '--archive', archive], {
          env: { HOME: home, SHELL: '/bin/bash', PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
          stdio: 'pipe',
        });

      const homeFresh = join(work, 'home-fresh');
      mkdirSync(homeFresh, { recursive: true });
      const profile = join(homeFresh, process.platform === 'darwin' ? '.bash_profile' : '.bashrc');
      const comment = '# export PATH="$HOME/.local/bin:$PATH"';
      writeFileSync(profile, comment + '\n');
      runInstall(homeFresh);
      runInstall(homeFresh);
      expect(readFileSync(profile, 'utf8').match(/Added by OpenChessCoach/g)).toHaveLength(1);
      const launch = execFileSync('bash', ['--noprofile', '--rcfile', profile, '-ic', 'openchesscoach --version'], {
        env: { HOME: homeFresh, PATH: '/usr/bin:/bin' }, stdio: 'pipe', encoding: 'utf8',
      });
      expect(launch.trim()).toBe('OpenChessCoach 0.6.0');

      if (process.platform === 'darwin') {
        expect(existsSync(join(homeFresh, '.bash_profile'))).toBe(true);
        expect(readFileSync(join(homeFresh, '.bash_profile'), 'utf8')).toContain('.local/bin');
        expect(existsSync(join(homeFresh, '.bashrc'))).toBe(false);

        const homeWithBashLogin = join(work, 'home-bash-login');
        mkdirSync(homeWithBashLogin, { recursive: true });
        writeFileSync(join(homeWithBashLogin, '.bash_login'), '# existing bash_login\n');
        writeFileSync(join(homeWithBashLogin, '.profile'), '# existing profile\n');
        runInstall(homeWithBashLogin);
        expect(existsSync(join(homeWithBashLogin, '.bash_profile'))).toBe(false);
        expect(readFileSync(join(homeWithBashLogin, '.bash_login'), 'utf8')).toContain('.local/bin');
        expect(readFileSync(join(homeWithBashLogin, '.profile'), 'utf8')).not.toContain('.local/bin');

        const homeWithProfile = join(work, 'home-profile');
        mkdirSync(homeWithProfile, { recursive: true });
        writeFileSync(join(homeWithProfile, '.profile'), '# existing profile\n');
        runInstall(homeWithProfile);
        expect(existsSync(join(homeWithProfile, '.bash_profile'))).toBe(false);
        expect(readFileSync(join(homeWithProfile, '.profile'), 'utf8')).toContain('.local/bin');
      } else {
        expect(existsSync(join(homeFresh, '.bashrc'))).toBe(true);
        expect(readFileSync(join(homeFresh, '.bashrc'), 'utf8')).toContain('.local/bin');
      }
      execFileSync('bash', [resolve(REPO, 'scripts', 'install.sh'), '--uninstall'], {
        env: { HOME: homeFresh, SHELL: '/bin/bash', PATH: '/usr/bin:/bin' }, stdio: 'pipe',
      });
      expect(readFileSync(profile, 'utf8').trim()).toBe(comment);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
