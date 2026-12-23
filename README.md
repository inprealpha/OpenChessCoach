# OpenChessCoach

White played **1. f3 e5 2. g4**. Can you find Black’s checkmate? Now give White a second chance. What if the knight had moved instead of the g-pawn?

![Black to move after 1. f3 e5 2. g4. Find mate in one.](https://raw.githubusercontent.com/inprealpha/OpenChessCoach/main/site/og.png)

**Play both sides in a minute.** [Download the preview source ZIP](https://github.com/inprealpha/OpenChessCoach/archive/refs/heads/main.zip), extract it and open `site/index.html`. This little exercise works offline. You can tap pieces, drag them, or use the arrow keys and Enter. No account, upload or installation.

**The full app works on its own, and gets a Coach you can talk to if you have Claude or Codex.** On its own it is free, with no account:

- **Your mistakes come back as practice.** You look for a better move in a position from your own game, and the app says why the one you played failed.
- **A game stops at a Mistake or Blunder.** The app says what the move allows, such as “Qxh7 puts the queen where Black’s knight can take it”, and you can take it back.
- **Opponents play like people** rated 400 to 2000 on Lichess, with the same kinds of mistakes.
- **64 Lessons and real Puzzles**, from your first moves to the end of intermediate level.

A Coach adds conversation: ask why about any move, and get a Review’s key moments explained in words.

<!-- Release step 1 (docs/releasing.md): show this section with the first release that has the standalone archives.
## Install

You need no account and no subscription. The app brings its own Node.js, adds an icon, and opens in your browser. Allow 100 MB for the download.

**With Claude Code or Codex**, paste this and approve its two steps, reading the page and running the installer:

```text
Install OpenChessCoach on this computer by following https://raw.githubusercontent.com/inprealpha/OpenChessCoach/main/INSTALL.md
```

**Or run one line yourself.** In Terminal on macOS or Linux:

```sh
curl -fsSLo /tmp/openchesscoach.sh https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.sh && bash /tmp/openchesscoach.sh
```

In PowerShell on Windows:

```sh
powershell -ExecutionPolicy Bypass -c "irm https://github.com/inprealpha/OpenChessCoach/releases/latest/download/install.ps1 | iex"
```

Open it from its icon next time. **Settings → Stop the app** ends it. The same line updates it.
-->

## Run the 0.6 preview

You need no account and no subscription. The standalone installer isn’t available yet. The older 0.5.2 package requires Claude Code.

1. [Download the 0.6.0-rc.1 source ZIP](https://github.com/inprealpha/OpenChessCoach/archive/refs/heads/main.zip) and extract it if you haven’t already.
2. Install [Node.js 22.19 or newer](https://nodejs.org/en/download) with npm. Choose an LTS version.
3. Open a terminal in the folder containing `package-lock.json`.
   - **Windows** — Open that folder in File Explorer, type `powershell` in the address bar and press Enter.
   - **macOS** — Open Terminal, type `cd` followed by a space, drag the extracted folder from Finder into Terminal and press Return.
4. Run these lines one at a time. In Windows PowerShell use `npm.cmd` in place of `npm` if scripts are restricted.

```sh
npm ci
npm run build
npm start
```

The first line downloads several hundred MB and can take a few minutes. The app opens in your browser. Keep the terminal open while you play. Press **Ctrl+C** there to stop. Run just the last line next time. After updating the source, repeat all three steps. To close the terminal and keep playing, start with `npm start -- --background` and stop in Settings.

**Upgrading from 0.5.2?** Finish syncing offline games first. Stop the old desktop and start the preview with the same data folder. Reload any tabs you left open, even if they say **Desktop connected**. Your games, pairing and Coach stay in place.

## Try your first Review

1. Choose **I don’t play online**, pick your level and select **Skip to the main menu**. If asked about phone setup, choose **I’ll do it later**.
2. Choose **Try a sample Review**. On an empty library it’s under **Import your games**. It goes once you have a game of your own.
3. Choose **Start the Review**. The Italian Game opens at **11. Bxf7+**. The sample uses saved Stockfish lines and stays out of your Player Profile.
4. Step through the game, or play a different move on the board and let the Engine answer.

To show a friend the same position, choose **⋯ → Save sample puzzle**. Preview the board and download the image. It includes no names, notes or private links.

Link your Lichess or Chess.com account in the first steps or in your Player Profile, and the games you finish there arrive when you open the app, starting with the last 30 days. For your whole history, or for games you have as text, use **Import your games** or **Import more**. Select Lichess or Chess.com and enter a public username, or paste a PGN with one game or many. Check the side and result before starting. A Review saves the grades first. If a Coach stops halfway through, you can read the grades and choose **Finish explanations** when it’s available again.

Before a Review, you can look for better moves yourself: choose **Try them first**, and the
Review is made while you try.

Your mistakes come back in **Second chances**, on the main menu. While it is
idle, the desktop looks through your 40 newest games with its own Engine. It puts first the big
mistakes that players at your level usually avoid. Any sound move solves a position, not only
the best one. Solve it at the first try on three different days and it is fixed. This uses none
of your AI plan. The Coach only answers when you ask why.

Your Player Profile shows whether you are getting better: your Lichess or Chess.com rating over the
past year, beside how far luck alone moves a rating. It also shows how often you go wrong.

## Add a Coach you can talk to

A new install starts with the Coach off, and no moves go to a Coach provider until you choose one. The first steps offer the Coaches you are signed in to. Or set up one of these on your desktop, then choose **Check again** in **Settings**.

| Coach | What to set up on your desktop |
| --- | --- |
| Claude | [Claude Code](https://claude.com/claude-code) with a supported paid plan or API access |
| Codex | [Codex CLI](https://developers.openai.com/codex/cli/) with ChatGPT sign-in or an API key |
| Pi | [Pi](https://pi.dev/) with a configured model provider |
| OpenCode | [OpenCode](https://opencode.ai/docs/) with a chosen model. Some Zen models are free and rate-limited. |

Your choice applies to paired devices. The app remembers the selected provider. If a provider is unavailable, check its sign-in or change the choice in Settings. Ask, Hints and Live Coaching may use your plan. With a Coach, Live Coaching can send moves as you play. A Review can make several calls. Check the model, prices and data terms before you choose it. To keep the Coach off for one session, start with `npm start -- --coach off`.

**What Claude costs.** A month with the Coach (12 games, 4 Lessons and 10 questions) comes to about $4 to $6 at Anthropic’s list prices on the **Best** quality, or about 20 cents on **Thrifty**. That is our own measurement from December 2026, and it is what you pay with an API key. When Claude Code is signed in with your Claude plan, you pay nothing on top of the plan: the Coach [counts towards your plan’s limits](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan), and only usage credits you turned on yourself are charged beyond them. If `ANTHROPIC_API_KEY` is set on your computer, Claude Code uses that key instead of your plan. We haven’t measured the other Coaches.

Stockfish judges the moves. Coach explanations may contain mistakes. Try the line on the board to check the advice.

## Your data and phone

- The desktop stores games, your Player Profile, Coach requests and responses. When you use a Coach, the selected service can process positions, moves, Engine lines, questions and goals. Public game and rating lookups contact the chess site you choose. The desktop downloads Maia once from GitHub (21 MB) in the background: it plays your rated opponents and predicts moves for the Coach. Phones that keep the app for offline play get a smaller copy from your desktop. No moves leave your devices for it.
- The app can ask whether you want to share how much you use it with the people who make it. It sends nothing unless you say yes. What it sends is one list of numbers for each day of use, with a random number in place of your name: Lessons finished, screens opened, requests that failed and so on, with the app’s version, your operating system and which Coach is on. Your games, username and words are never in it, and the app shows you the whole list. Turn it off in **Settings**, and what you sent is deleted. This version has nowhere to send it yet, so it doesn’t ask.
- On a trusted Wi-Fi network, scan the QR code shown on your desktop. Keep the desktop running. Anyone with the pairing code or private link can access your games and use an enabled Coach. **Settings → Reset pairing** signs other devices out.
- If pairing fails, check that both devices can reach each other on the same private network. Guest networks and VPNs can prevent this. For use away from home, **Connect another way** opens an optional Cloudflare tunnel. Its address changes on restart. A stable HTTPS address such as Tailscale Serve also works.
- Offline reopening requires a previously cached app on localhost or HTTPS. Plain Wi-Fi addresses need the desktop to load the page. Recent Reviews, progress and offline games can live in browser storage. Reconnect to the same address to finish syncing before clearing browser data. The browser also keeps the next week of your second chances, so you can practise them while the desktop is off.
- To remove this source preview, stop it and delete the extracted folder. Your data stays in `%APPDATA%\ai-chess-coach` on Windows, `~/Library/Application Support/ai-chess-coach` on macOS or `$XDG_DATA_HOME/ai-chess-coach` on Linux (usually `~/.local/share/ai-chess-coach`). Stop the app before backing up or moving that folder.

## Help

**The browser didn’t open.** Start the app again: it opens the copy that is running. If port 8737 is busy, the app takes the next free one. Phones then have to scan again, so you can choose a fixed one with `npm start -- --port 8750`. For this desktop alone, add `--host 127.0.0.1`.

**Want to see how much you used it?** Run `npm start -- --counts`. It lists numbers for the last four weeks, such as days used, Reviews and second chances. There are no names, games or words of yours in it, and this command sends it nowhere.

**Need to report a bug?** Run `npm start -- --support` and review the one-line summary. In your [public bug report](https://github.com/inprealpha/OpenChessCoach/issues/new/choose), use text only. Include the app and OS versions, steps, expected result and what happened. Describe errors in your own words. Leave out terminal screenshots, QR codes, pairing codes, private addresses, links, account details and games.

Options: `--port` (default 8737), `--host` (default all interfaces), `--data-dir`, `--coach`, `--no-open`, `--background`, `--stop`, `--counts`, `--support`, `--version`, `--help`.

## For contributors

From a checkout of this revision, run `npm ci` and `npm run build`. To explore a disposable desktop with a real Engine, simulated Coach and recorded imports, run the following commands. Keep the first command’s output private. Open its `pairUrl` locally. Cleanup removes the disposable data and keeps evidence.

```sh
npm run -s verify
npm run -s coachctl -- doctor
npm run -s coachctl -- cleanup --run YOUR_RUN_ID
```

If using the sandbox setup script, run `bash scripts/sandbox/prepare.sh --strict` for development and CI. Plain `prepare.sh` is for best-effort cloud startup and can exit successfully after a failed step.

For the full checks, run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npx playwright install chromium` and `npm run test:journeys`. Linux may need `npx playwright install --with-deps chromium`. Live provider checks use real account limits. The sample lines can be regenerated with `node data-prep/sample-review.ts`.

See [AGENTS.md](https://github.com/inprealpha/OpenChessCoach/blob/main/AGENTS.md), the [verification guide](https://github.com/inprealpha/OpenChessCoach/blob/main/.claude/skills/verify/SKILL.md) and [release checks](https://github.com/inprealpha/OpenChessCoach/blob/main/docs/releasing.md).

## Licence

GPL-3.0-or-later. See [third-party notices](https://github.com/inprealpha/OpenChessCoach/blob/main/THIRD_PARTY_NOTICES.md) for Stockfish, Maia, the pieces, fonts and learning materials.
