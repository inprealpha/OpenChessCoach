# Feature map

For each feature: where a Player finds it, how to drive the parts that are hard to reach, what surprises people, and the journeys in `e2e/journeys/` that prove it. The journeys hold the details. Read theirs for the feature you change, and write here only what a journey can't tell you.

The seeds are in `packages/backend/src/verify/seed.ts`. `default` is a casual Player with a phone paired and one game: game 1, an Italian Game with the Player as White and two key moments, 11. Bxf7+ and 12. Bg5. `empty` is a fresh install. `many-games` has 60 more games.

True everywhere:

- On the Board, in a line of the Player's own and mostly in an Engine Game, the browser's Engine grades a move. In a Lesson, a Puzzle, Second chances and a Review the desktop's does, and it finds what the Coach is told.
- The board's name differs by screen: `Board`, `Review board`, `Lesson board`, `Puzzle board`, `Engine Game board`.
- A grade shows once the Engine has finished: wait for the grade, not for the move.
- A move away from the game starts the Player's own line (`packages/web/src/lib/variation.svelte.ts`). The game never changes.
- Verify mode never loads Maia-3. A journey that needs it puts a stand-in in its place.

## Main menu

`#/`. Journeys: `menu`, `new-games`.

- The card shows the first of these that fits: a game in progress, a second chance, the next game once the day's practice is done, the next Lesson. A game left alone for 12 hours comes after a second chance.
- `Try a sample Review` shows until the Player has a game of their own. The sample never counts towards the Player Profile.
- `#/menu` opens the menu on an `empty` run, before first run is done.

## First run and Player Profile

An `empty` run, then `#/profile` and `#/settings`. Journeys: `first-run`, `coach-setup`, `wishes`, `share-usage`.

- To drive it: pick Lichess, type `CoachVerify` (rated 1612) and press `Find my games`. chess.com has `coachverify` (1488). `NoSuchPlayer` doesn't exist and `BusyPlayer` is refused for asking too often.
- A linked rating sets the level.
- The Coach starts off in the real app. Verify mode starts with the fake one on.

## Pairing and the phone

The QR code at start and in Settings. Journeys: `pairing`, `phone`, `lan`.

- `coachctl pair` pairs a device and `coachctl db get devices` lists them. A reset also revokes the run's own token, so do it last.
- Only a phone or tablet counts as a phone. In a journey, use a second browser context with an iPhone's user agent.
- The Wi-Fi address is plain http, which browsers don't trust: no service worker there and no `crypto.randomUUID`. Only `lan.spec.ts` sees that.
- After two minutes without a phone, first run offers another way in. Move the page's clock on with `page.clock.fastForward('02:00')`.
- `CHESS_COACH_DESKTOP_SYSTEM=windows` shows the words for Windows.

## Board

`open the Board` under Paste a PGN in Games, or `#/board`. For a position, press `Set up a position`. Journeys: `board`, `board-keyboard`.

- To see a threat: 1. e4 e5 2. Qh5 Nc6 3. Bc4 with `Show threat` on. To see a mate: 1. f3 e5 2. g4.
- The Board always names White's winning chances, also after a flip.
- The arrow keys step through the moves, except while the keyboard is on the squares or in a text box.

## Why Question

The Coach panel beside a board, or `Ask why` on a phone. Journeys: `board`, `review-draft`, `own-thought`, `wishes`.

- `coachctl ask-why --fen "<fen>" --move Nf3 --question "…"` asks one, and `coachctl db get coach_calls` shows what the Coach was told, what it answered and what was taken out.
- `coachctl coach script --reply '{"text":"…","arrows":[{"uci":"a2a4","brush":"red"}]}'` sets the next answer. A move the Engine didn't give must not reach the board.
- `coachctl coach status --unavailable "<why>"` takes the Coach away. `coachctl coach script --limit` acts as if the owner's usage had run out.
- What the Coach asked the Engine is in `coach_questions`.
- The Coach offers a Wish only for words that are in the Player's question: script `"wish"` with the same words.

## Your games

`#/games`, or `#/games/import` to land in the form. Journeys: `imported-game`, `import-safety`, `new-games`.

- `coachctl import-pgn --file game.pgn --side white` brings in one game, `--names a,b` many.
- The sites answer from `packages/backend/recordings/sites.json`.
- To see games arrive by themselves: `coachctl clock --set 2013-01-06T12:00:00Z`, link `CoachVerify` in the Player Profile, open `#/`.
- A deleted game never comes back from a site. Pasting it does bring it back.

## Review

`#/review/<gameId>`, one screen before, during and after the Review is made. Journeys: `scoresheet`, `imported-game`, `review-words`, `review-return`, `review-draft`, `auto-reply`, `how-common`.

- `coachctl review --game 1` makes one. `?ply=21` opens it at 11. Bxf7+.
- It opens as soon as it is graded, with no Coach call. The Coach then writes the open moment and the next one, so count the rows in `coach_calls`.
- It opens before the move, and the percentage beside a move is the one after it.
- A Review being made goes on when the page is closed. It stops only with the desktop.
- `Auto reply` makes the opponent answer a move the Player tries. Turn it off to play both sides.
- "How many go wrong here" and "You got this right" need Maia-3 and the looking through that Second chances does.

## Second chances

`#/second-chances`, or `?game=<id>` for one game. Journeys: `second-chances`, `how-common`, `own-thought`.

- The desktop finds them while idle, in the 40 newest games. `coachctl db get second_chances` lists them.
- A move that works gets its verdict at once. After one that is refuted the Player is asked for the opponent's best answer, and the reason waits for it. Not when there is only one answer, and only one time in four once they nearly always find it (`asksReply`). With `?game=<id>`, right after a game, the way on is `The whole game`.
- The clock stands still in verify mode. `packages/backend/test/second-chances.test.ts` moves the days on, and `coachctl days` plays a month of them (SKILL.md, section 3).
- `#/puzzles/safe-moves` shows other people's positions on the same screen. Verify mode has them only with `npm run verify` or `newPositions` in a test's options.
- They ask a Player below 1400 which of three moves are mistakes, and a stronger one for a move. `UPDATE profile SET level = 'club'` gives the second kind.
- A first move in a Lesson that is a Mistake or a Blunder comes back here from the next day: `coachctl db get lesson_misses`.
- `Play on from here` needs a position that is won. The seeded ones aren't: `second-chances.spec.ts` has one.

## Engine Game

`#/engine-game`. Journeys: `engine-game`, `offline`.

- `coachctl play --moves "e4 Nf3" --resign` plays one.
- 1. g4 is a Mistake, and passes without a word until the game is over. 1. e4 d5 2. Ba6 is a Blunder, which is asked about first: `b8a6` is the answer. A Blunder that only misses a chance passes too: play on from `side=white&moves=d2d4+g8f6+b1c3+f6e4`, then `e2e3`.
- The game waits while the Player looks back or tries a line of their own. Nothing grades that line until `Analyze`.
- In verify mode the browser's Engine plays the opponent, so its replies repeat. `holdBrowserEngine` in `engine-game.spec.ts` makes it wait.
- The same game open in two tabs becomes two games as soon as both have moved.

## Lesson

`#/lessons`, `#/lesson/<id>`, and `#/play-out/<id>` for endgames. Journey: `lesson`.

- The moves to play are in `data/lessons/<id>.json`, under `parts[].mainLine`.
- The seeded Player is casual, so the beginner Lessons count as known, except three about habits.
- To see the Coach after another move, type something with it. With nothing typed, the text written for that move shows (`wrong` in the Lesson's file), and only on Best does the Coach speak about a failing move that has none. An answer that gives a move away is dropped, and then the app's words stay.
- With the desktop away the browser's Engine grades the move.

## Puzzle

`#/puzzles`, `#/puzzles/<lessonId>`, `#/puzzles/knight-forks` or `#/puzzles/free-pieces`. `#/puzzles/safe-moves` is under Second chances. Journeys: `puzzles`, and `player-picture` for the ideas missed in the Player’s own games.

- The Puzzle's id is on its region as `data-puzzle-id`, and its moves are in `data/puzzles.json` or `data/theme-puzzles.json`.
- Among the knight forks and the free pieces, those with `fails` come once eight are solved without a wrong move: about every second one.
- Only the first try counts. The app remembers which Puzzles are done, so wait for the id to change.

## Exploring a position

Any board once the answer is out. Journey: `explore`.

- The game's own next move steps along the game. Any other move starts a line, and `Back to …` drops it.
- A question about such a line sends only its moves, so the Coach quotes no score from the Review.

## Your rating and How you play

Regions of `#/profile`. Journeys: `rating`, `player-picture`.

- The recorded sites have too few games for either. The journeys bring their own.
- Only the question box in How you play asks the Coach. Opening the screen starts the Engine on the newest 300 games, and the region follows along.

## The first meeting

What the menu leads with until it is read once, then `#/meeting`. Journey: `meeting`.

- It needs 50 own games that the Engine has looked through, and a mistake made twice in the same position for the board. The journey brings both. In a real history it takes 5 to 10 minutes.
- To see it again, delete `meeting:read` from `meta` while the app is stopped.

## The piece of work on the main menu

`Work on this in my games` under an answer in How you play or under What to work on, or `Yes, work on it` after a second chance whose mistake is of the kind that How you play says to work on (asked once while the app is open). Then a line above the rows of the menu, and `You are working on` in How you play. Journey: `work`.

- The counts cover only games played after the Player said yes, and that the Engine has looked through.

## Away from the desktop

Any screen with the desktop stopped. Journeys: `offline`, `second-chances`.

- `offline.spec.ts` stops the app and starts it again on the same port and data folder. For a desktop that falls silent, `kill -STOP <pid>` the run you started, and `kill -CONT <pid>` later.
- A service worker needs https or `127.0.0.1`, so the plain Wi-Fi address gets no offline app.
- Each address keeps its own token and its own waiting games. A quick tunnel's address changes at every start.

## Two devices

The app open on a phone and a desktop at once. Journey: `two-devices`.

- Pair a second browser context, cut its connection with `routeWebSocket`, act on both, bring it back.
- An Engine Game in progress stays on its device. Only a finished one is shared.

## The shape of the screen

Journeys: `frame`, `iphone-insets`, `safari-bars`, `accessibility`, `welcome-page`. They cover the board staying in view, Safari's bars, the notch, the keyboard, large text and screen readers.
