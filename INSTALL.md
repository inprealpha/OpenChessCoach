# Install OpenChessCoach on this computer

For an agent, such as Claude Code or Codex, whose owner asked it to install OpenChessCoach. People can read here what it will do.

## 1. Run one line

macOS or Linux:

```sh
curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh
```

Windows, from any shell:

```sh
powershell -ExecutionPolicy Bypass -c "irm https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.ps1 | iex"
```

Allow it 10 minutes. It downloads about 100 MB, checks it against the release's checksums and installs it for this person alone, in their own folder. It adds an icon, starts the app and opens it in their browser. It brings its own Node.js, so install nothing else. The same line updates the app later and keeps the games.

It worked when it says `running: http://localhost:` and a number. Nothing more needs checking.

If it says that an older version is still open, ask your owner to press Ctrl+C in the terminal where it runs. Then run the line again.

## 2. Tell your owner

- The app is open in their browser. It asks a few questions. If it finds a Coach that is ready on this computer, such as Claude or Codex, one of them is whether to use it.
- If they expected a Coach and weren't asked, the app's **Settings** says beside each one what it needs. Then they choose **Check again** there. Everything else works without one.
- Tomorrow, open **OpenChessCoach** from its icon: with Spotlight on a Mac, from the Start Menu on Windows or the applications menu on Linux. Name only the one this computer has. No terminal is needed.
- If they used it on another computer, their games can come along: the [README](https://github.com/inprealpha/OpenChessCoach#your-data) says how.
- It keeps running so that their phone can reach it. **Settings → Stop the app** ends it. While it is off or asleep, their phone has no Coach and only the games it keeps. In **Settings** they can have it start when they log in.

## Remove the app

An agent does this only when its owner asks. These lines stop the app and remove it with its icon. The games stay. On Windows, **Settings → Apps** removes it too.

macOS and Linux:

```sh
curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh --uninstall
```

Windows:

```sh
powershell -ExecutionPolicy Bypass -c "& ([scriptblock]::Create((irm https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.ps1))) -Uninstall"
```

## Leave alone

- **Sign-ins.** Don't sign in or out of anything, and don't read or copy any key or login.
- **The pairing code.** It opens the owner's games. Don't look for it or repeat it.
- **Administrator rights.** None are needed. Don't use `sudo`.
- **Other ways to install.** If the line fails, show your owner its last message and stop. They can [report it](https://github.com/inprealpha/OpenChessCoach/issues).
