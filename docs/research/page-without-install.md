# How far does a web page alone go?

A one-off measurement, 23 December 2026, of the page in `packages/web/src/try/`: type a Lichess username, and one of your own mistakes comes up to play again. Static files, no install, no desktop, no Coach. It isn't published anywhere: that is the owner's decision.

## Short answer

It works, and it is as reliable as the desktop. On a phone four times slower than the test machine, the first mistake is on the board 7 seconds after pressing the button (13.7 at worst, 24 players). Of the mistakes it shows, a deeper Stockfish disagrees with 5.9%; of the desktop's, 7.0%.

Not shown: any real phone, and the real Lichess in an ordinary browser.

## Seconds to the first mistake

Games of 24 real Lichess players rated 800 to 2000, two for every 100 points, picked from a public list of games. The page asks for the newest 30 and starts on the first as it arrives.

| Phone and connection | Players | From the button: median, worst | From opening the page: median, worst |
| --- | --- | --- | --- |
| 4 times slower, Wi-Fi (40 Mbit/s), 5 s spent typing | 24 | **7.1 s, 13.7 s** | 12.5 s, 19.0 s |
| 6 times slower, 4G (9 Mbit/s), name filled in at once | 9 | 14.7 s, 17.7 s | 15.4 s, 18.4 s |
| Safari's engine, page and Engine together on a quarter of a core, no wait for the download, 5 s typing | 6 | 12.0 s, 14.9 s | |
| 4 times slower, slow 4G (1.6 Mbit/s), 5 s typing (two Engines) | 3 | 38 s, 39 s | 45 s, 46 s |

- The bar was 20 seconds. Only the slow connection misses it, because of the Engine's download.
- The next mistake is there at once (0.2 s): the Engine finds it while the Player thinks.
- After the Player's move and the answer to it, the verdict takes 2.4 s (6.5 at worst). On the phone six times slower, 3.4 s (11.6 at worst).
- The page downloads 7.8 MB, 7.3 of it Stockfish. A host that compresses files brings that to about 6 MB. The browser may keep it for the next visit.
- It uses up to 227 MB of memory.
- A second Engine beside the first was tried. The median stayed at 7.1 s, the worst fell from 13.7 to 10.7 s, and memory rose to 318 MB. One is enough.

## Are they really mistakes?

The five newest games of each of the 24 players, 120 games with 4,105 moves of theirs, looked through by the page's own code in Chromium and by the desktop's (three threads). Then Stockfish 16, native, with its larger network, judged at depth 20 every move that the desktop or the page had picked or that lost 0.12 or more at depth 12. By that judge there are 501 Mistakes and Blunders in games not yet decided.

| | Found | The judge disagrees | of those, clearly wrong (under 0.1 lost) | Missed |
| --- | --- | --- | --- | --- |
| Desktop | 430 | 30 (7.0%) | 9 | 101 (20.2%), 14 of 300 Blunders |
| Page | 410 | 24 (5.9%) | 7 | 115 (23.0%), 23 of 300 Blunders |

They agree on 387. The first mistake of each game, which is what a visitor sees first, was wrong once in 110 games (the desktop: 2 in 111). The difference between the two is within chance.

Missing one in four doesn't matter here: a player has more mistakes in 30 games than they will play in a visit.

## What stands in the way of a visitor

| | What happens |
| --- | --- |
| A wrong name | "Lichess has no player called …", and the cursor is back in the name |
| No games, or only variants | Says that there are no finished games of standard chess |
| Lichess's limit (429) | Says that Lichess gets too many requests from this connection, and to wait a minute. The limit is per visitor, not shared by all of them, because each browser asks for itself |
| Lichess is down or unreachable | Says so |
| Plays only on chess.com | Pastes one game and picks a side. See below |

- **Lichess lets any page ask** (`access-control-allow-origin: *`). It answers automated browsers with a 404, by a list of their names that ordinary browsers aren't on. So the tests use stored replies, and a person has to open the page once to see the last step.
- **chess.com names could probably work too.** Its list of a player's months can be read by any page. The games of a month were refused from the cloud ("Archive crawl was too heavy"), so whether a page can read them is open. That would reach many more people, and needs one try from an ordinary browser.

## What the rest of the app would still need the desktop for

ADR 0001 keeps the app on the owner's desktop because of the Coach: it runs on the owner's own subscription, through a program that can't run in a browser. These are the parts, not a proposal.

| Part | Without a desktop |
| --- | --- |
| Board, Move Grades, Puzzles, Lessons, Engine Games | Run in the browser today, with the desktop off. Lessons and Puzzles are about 1 MB of data |
| A rated opponent that errs like a person (Maia-3) | Runs in the browser (ADR 0023). The 4.9 MB model comes from the desktop, so somebody would have to host it |
| Second chances | This page. Coming back on later days needs memory: see "Keeping anything" |
| Reasons for a mistake | The checked ones run in the browser. The Coach's words don't |
| Reviews | The grades could, with a deep search for every move. The summary and the explanations are the Coach's |
| Looking through many games | Slow. A game took the page 12 s in the comparison above, at the machine's full speed, so perhaps 45 s on a phone (calculated, not timed). Forty games are half an hour with the screen on |
| Games that arrive by themselves | Only while the page is open |
| Keeping anything | One browser on one device. A fetched game takes 2 KB, looking through it about 8 KB and a Review about 50 KB, so 1,000 games with 100 Reviews are about 15 MB. Safari deletes what a site stored after seven days of use without a visit, unless the site was added to the home screen. Nothing carries over from the phone to the laptop without an account or a file |
| The Coach | No. It needs the desktop, or a key of the visitor's own, or a service somebody pays for |

So the options:

1. **The page as a taste of the app.** What is built. Nothing changes in ADR 0001: no account, no service, no data.
2. **The app without a Coach, in the browser.** Everything above but the Coach and Reviews in words, kept on one device. It would reach people who won't install anything. It doesn't need a second way to keep data: in a throwaway test the backend's own request handlers and SQLite ran in a Web Worker, unchanged, behind about 40 lines of adapter. The first run, a Lichess import, second chances, a Review without a Coach and a reload all worked, in Chromium and in WebKit. The costs are a guard for a second tab, a file to save and restore a Player's data, people who lose theirs in Safari, and new words wherever the app says "your desktop". ADR 0001 would have to say that an install is needed for the Coach and for keeping history, not for the app.
3. **A hosted service.** Accounts, other people's data and a bill. Against ADR 0001, and nothing measured here asks for it.

## If it is hosted

- Any host for static files will do. No special headers are needed, and it works from a folder, such as `/try/` beside the welcome page (`site/`).
- GitHub Pages asks sites to stay under 100 GB a month. That is about 13,000 first visits at 7.8 MB.
- It ships Stockfish (GPL-3.0), so it has to link the source of the page and of Stockfish. The page links this repository, whose third-party notices link Stockfish's.
- The host sees each visitor's address, as any host does. Lichess sees the visitor's address and the name they typed.

## How far to trust this

- The phones are simulated: an iPhone's screen size in Chromium, with the page's thread and the Engine's thread each held to a quarter or a sixth of a processor core. In Safari's engine the two couldn't be held apart, so there they share a quarter of a core.
- Lichess's replies were stored, and given to the page after the time the last game would take at the pace measured that day (0.4 s, then 25 games a second). The real page gets the first game sooner.
- The judge is Stockfish too. It is deeper, a different version and another network, not a second opinion from somewhere else.
- The two comparisons each ran once. The desktop's threads make its result vary a little from run to run.
