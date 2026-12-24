# Feature map

Every Player-facing feature, how a Player reaches it, how to drive it and the end state that proves
it works. A feature isn't done until its entry passes. Each entry names its Player journey in
`e2e/journeys/`; run every journey to check the whole map against the app:

```bash
npm run build -w @chess-coach/web && npm run test:journeys
```

| Feature | Reached from | Journey | File |
| --- | --- | --- | --- |
| Main menu and navigation | the root (`#/`) once first run is done, or Main menu in Review options on a phone | `menu.spec.ts` | [main-menu.md](main-menu.md) |
| Pairing (and away-from-home access) | the QR code on the desktop, `#pair=<code>` | `pairing.spec.ts` | [pairing.md](pairing.md) |
| Play on your phone (first run's second step) | first visit on a desktop | `phone.spec.ts` | [phone.md](phone.md) |
| Board and Engine (keyboard play, Move Grades, Lines, Moves and Coach) | Main menu → the small Board link | `board.spec.ts`, `board-keyboard.spec.ts` | [board-and-engine.md](board-and-engine.md) |
| Why Question | the Coach panel or the Ask button on the phone Scoresheet | `board.spec.ts`, `review-draft.spec.ts`, `own-thought.spec.ts` | [why-question.md](why-question.md) |
| First run and Player Profile | first visit after pairing; the profile icon in the header | `first-run.spec.ts`, `coach-setup.spec.ts` | [first-run-and-player-profile.md](first-run-and-player-profile.md) |
| Questions about your play | the Player Profile | `play-questions.spec.ts` | [play-questions.md](play-questions.md) |
| Your rating (am I getting better?) | the Player Profile | `rating.spec.ts` | [rating.md](rating.md) |
| Lesson (the four tracks, the Player's next Lesson) | Main menu → Lessons, or first run's `Start with this Lesson` | `lesson.spec.ts` | [lesson.md](lesson.md) |
| Puzzle (Hint, then Show the solution) | Main menu → Puzzles, or the end of a Lesson | `puzzles.spec.ts` | [puzzles.md](puzzles.md) |
| Imported Game | Main menu → Your games, Import your games or Import more | `imported-game.spec.ts` | [imported-game.md](imported-game.md) |
| Second chances | the main menu's lead card or its Second chances | `second-chances.spec.ts`, `how-common.spec.ts`, `own-thought.spec.ts` | [second-chances.md](second-chances.md) |
| Scoresheet | Your games → Review or Open Review, Latest game, a sample Review or the end of an Engine Game | `scoresheet.spec.ts`, `review-draft.spec.ts`, `how-common.spec.ts` | [scoresheet.md](scoresheet.md) |
| Review (grading, overview and key moments) | Start the Review; Review options → Game summary | `imported-game.spec.ts`, `first-run.spec.ts` | [review.md](review.md) |
| Engine Game, with Hints, Live Coaching and looking back | Main menu → Play a game | `engine-game.spec.ts` | [engine-game.md](engine-game.md) |
| Exploring a position (variations, Back to the game) | a move on the Review board, a complete Lesson's, a finished Puzzle's or Engine Game's, an Engine Game's earlier position during play, or the Board after stepping back or from an Engine line | `explore.spec.ts` | [explore.md](explore.md) |
| Offline mode | any screen while the desktop is unreachable | `offline.spec.ts` | [offline-mode.md](offline-mode.md) |
| Two devices (one Player on a phone and a desktop) | the app open on both | `two-devices.spec.ts` | [two-devices.md](two-devices.md) |

The seed (`packages/backend/src/verify/seed.ts`): `default` is a casual-level Player with a
paired phone and one Imported Game (game 1, an Italian Game, the Player as White, with two key moments for White,
the Mistakes 11. Bxf7+ and 12. Bg5, and one other standout move, Black's 9… d5, the only good move there. White's
Inaccuracies 18. d5 and 24. Bxc5 are not key moments; the fake Coach has a recorded overview of the game). `empty` is a fresh
install (with first run done, `#/menu` shows the menu with no games).
