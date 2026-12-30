# OpenChessCoach

**Learn chess from your own mistakes.** Keep playing on Lichess or Chess.com. Type your username there, and the app goes through your games with Stockfish. You try your worst moments again. It says in words why your move failed, and on a later day it asks you the same position again, to see if you still find the move.

![The queen gives check on h7 and works: it wins a bishop and a knight. Below it, the move played in the game: “Kg1, Blunder. The queen on h3 was already under attack, and Black’s knight can take it. You lose a queen and a pawn. This one will be back another day, to see if you still find it.”](https://raw.githubusercontent.com/inprealpha/OpenChessCoach/main/docs/images/second-chance.jpg)

It is free for as many games as you like, runs on your own computer and needs no account. Here is what it adds to the site you play on:

- **Your mistakes come back**, from all your games together, on up to two later days. Learn from your mistakes on Lichess and Game Review on Chess.com take one game at a time.
- **One thing to work on, counted in your games.** For example: “In 10 games you leave something to be taken 13 times. Players 200 points higher: 7 times.” You can open the latest ones.
- **Practise against somebody you know.** Type a username, such as your next opponent’s. The computer opens as they do and then plays like a person of their rating.
- **A game can stop when you give something away.** The app says what the move allows, and you can take it back.
- **If you have Claude, Codex, Pi or OpenCode**, ask why about any move, or what costs you the most games. Stockfish judges the moves, and the Coach only explains them. You don’t need one for the rest.

There are also 64 Lessons, from your first moves to the end of intermediate level, and Puzzles from real games.

Nobody has shown yet that it makes you play better, and we don’t claim it.

## Install

This is the 1.0 beta. It downloads about 100 MB, adds an icon and opens in your browser.

**On Windows**, [download OpenChessCoach-Setup.exe](https://github.com/inprealpha/OpenChessCoach/releases/latest/download/OpenChessCoach-Setup.exe) and open it. Your browser may say that few people have downloaded it: choose to keep it. Windows then says “Windows protected your PC”. Press **More info**, then **Run anyway**. It says so because we haven’t paid for a certificate that names us. If there is no **Run anyway**, Windows allows only programs Microsoft knows, and this one won’t open there.

**On a Mac or Linux**, open the app called Terminal, paste this line and press Return:

```sh
curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh
```

A Mac may say “Possible malware, Paste blocked”. It says that about any line copied from a browser when you hardly ever use Terminal, and you can choose to paste it anyway.

**If you use Claude Code or Codex**, you can paste this sentence there instead, and approve both steps:

```text
Install OpenChessCoach on this computer by following https://raw.githubusercontent.com/inprealpha/OpenChessCoach/main/INSTALL.md
```

Do the same again to update it. **Settings → Stop the app** ends it. **To remove it**, use Settings → Apps on Windows, or [one line](https://github.com/inprealpha/OpenChessCoach/blob/main/INSTALL.md#remove-the-app) on a Mac or Linux. Your games stay.

**Coming from 0.5?** Sync games you played offline and stop the old app first. Your games stay. Reload any tab you left open.

With [Node.js 22.19 or newer](https://nodejs.org/en/download), `npx openchesscoach` runs it without installing.

## Your first evening

Type your Lichess or Chess.com username, and your games of the last 30 days arrive, or of the past year if those are fewer than ten. **Import your games** brings in older ones, or a PGN. No games, or only looking? Press **Choose my level instead**, then **Skip to the main menu**. There you can **Try a sample Review** or play a game.

## Add a Coach

The app starts without one, and sends nothing to a Coach until you choose it. Set one up on your computer, then choose it in **Settings**.

| Coach | On your computer | Tried on this version |
| --- | --- | --- |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup), signed in with a paid plan or an API key | Yes, every part |
| Codex | [Codex CLI](https://developers.openai.com/codex/cli/) 0.150 or newer, signed in with ChatGPT or an API key | Only with a small practice model |
| Pi | [Pi](https://pi.dev/) with a model | Only with a small practice model |
| OpenCode | [OpenCode](https://opencode.ai/docs/) with a model. Some are free, with limits. | Not yet |

**What it costs.** With Claude, a month of 12 games, 4 Lessons and 10 questions comes to about $3 to $5 at list prices on **Best**, and about 20 cents on **Thrifty**, by our own measurement in December 2026. On **Best**, ten Second chances add about 6 cents, and a Lesson’s wrong moves less than 1 cent, as most of their explanations are written in advance. You pay that with an API key, which Claude Code uses whenever `ANTHROPIC_API_KEY` is set. With a Claude plan it [counts towards your plan’s limits](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan). We haven’t measured the others.

Stockfish judges the moves. The Coach explains them, and can be wrong: try its line on the board.

## Your phone

On the main menu, press **Use it on your phone** and scan the QR code with a phone on the same Wi-Fi. The Coach and your older games need the desktop awake, with the app running. An installed app can start when you log in to your computer, if you tick that in **Settings**. While the desktop sleeps, the app still opens on the phone, with Lessons, Puzzles, Engine Games and your next Second chances. It also asks Lichess or chess.com for the game you have just played, finds your mistakes in it and makes its Review, without the Coach. Your browser keeps all that, except in a private window. Don’t press Reload meanwhile, which needs the desktop. If you did, close the tab and open the address again. **Anyone with the code can open your games and use your Coach**, so keep it private. **Settings → Reset pairing** signs other devices out.

**On a café’s or another shared Wi-Fi**, use one of the two ways below instead: what passes over plain Wi-Fi isn’t encrypted, so others there could read it and get in. With no phone to connect, start with `--host 127.0.0.1`, and nobody else can reach the app.

Away from home, **Settings → Away from home** makes a free Cloudflare address, a new one after each start. What the phone and the desktop tell each other then passes through Cloudflare. For one that stays, sign in to [Tailscale](https://tailscale.com/download) on both devices, run `tailscale serve --bg 8737` on the desktop and open the address it prints. Over these, not over plain Wi-Fi, the phone can also play, learn and solve Puzzles while the desktop is off.

## Your data

- Your games stay on your computer, in `%APPDATA%\ai-chess-coach` on Windows, `~/Library/Application Support/ai-chess-coach` on macOS or `~/.local/share/ai-chess-coach` on Linux.
- **A new computer?** Install the app there too. Finish the games you have open, on your phone too, then stop the app on both computers and put your old folder in place of the new one. Windows, macOS and Linux read the same folder. Your phone has to scan the QR code again. Use one computer from then on, as the two don’t share later games.
- A Coach you choose is sent positions, moves, Engine lines and your questions, with your level, your rating, how you asked to be taught and what the app has counted in your games. With a question you type, it is also sent your latest games and what it told you before, and it can look through your saved games. Your username and your opponents’ names are not sent.
- Lichess or Chess.com is asked for your games and rating, and for the public games of somebody you name as your opponent. Those aren’t kept. GitHub is asked once for Maia (21 MB), which plays the rated opponents on your own devices, and once a day whether a newer version is out. The first time you use **Away from home**, it is also asked for Cloudflare’s program.
- How you use the app is sent to nobody.

## Not tried yet

On this version:

- Codex, Pi and OpenCode with a real sign-in. All three worked in older versions, in November and December 2026.
- A real phone, on Wi-Fi or through Cloudflare. We tried the real Safari on two simulated iPhones, and test in Chrome’s engine at phone size. So we don’t know for how many days an iPhone keeps the app while the desktop is off.
- Tailscale, on any version. The steps come from its manual.
- Somebody’s own Mac or PC. GitHub’s computers install and start it on Windows, macOS and Linux. There we saw Windows’ own warning, but not what a browser says about the download, nor a Mac’s “Paste blocked”.

## Help

**The browser didn’t open, or the port is busy?** Start the app again: it opens the copy that is running. If port 8737 is taken it uses the next free one, and phones have to scan again. `--port 8750` keeps one port.

**Found a bug?** Open **Settings → Something wrong?** If the app doesn’t start, [report it](https://github.com/inprealpha/OpenChessCoach/issues/new/choose) with the line `--support` prints. Reports are public: leave out QR codes, pairing codes, private addresses and pictures of your terminal.

Options: after `openchesscoach` in a terminal, `--port`, `--host` (`127.0.0.1` keeps phones out), `--data-dir`, `--coach`, `--no-open`, `--background`, `--stop`, `--counts` (how much you used it), `--support`, `--version`, `--help`.

## For contributors

See [AGENTS.md](https://github.com/inprealpha/OpenChessCoach/blob/main/AGENTS.md). `npm run verify` starts a throwaway copy with a pretend Coach, and the [verification guide](https://github.com/inprealpha/OpenChessCoach/blob/main/.claude/skills/verify/SKILL.md) says how to test with it.

GPL-3.0-or-later. [Third-party notices](https://github.com/inprealpha/OpenChessCoach/blob/main/THIRD_PARTY_NOTICES.md): Stockfish, Maia, the pieces, fonts and learning materials.
