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
| Would you still play it? | Learn, or Review notes → Moments → Would you still play it? | `same-move.spec.ts` | [same-move.md](same-move.md) |
| Opening switch | Learn → Opening switch | `opening-switch.spec.ts`, `opening-controls.spec.ts`, `opening-games.spec.ts` | [opening-switch.md](opening-switch.md) |
| Read the reply | Learn → Read the reply | `read-the-reply.spec.ts` | [read-the-reply.md](read-the-reply.md) |
| Test my reasoning | Review → Test my reasoning, Learn → Test my reasoning | `test-my-reasoning.spec.ts` | [test-my-reasoning.md](test-my-reasoning.md) |
| Change one clue | Learn → Change one clue | `change-one-clue.spec.ts` | [main-menu.md](main-menu.md) |
| Test a plan | Learn, the Board, Review notes, or Try a plan on the phone Scoresheet | `test-plan.spec.ts` | [test-plan.md](test-plan.md) |
| Move order | Learn → Move order, or Review notes → Moments → Check move order | `move-order.spec.ts` | [move-order.md](move-order.md) |
| Pairing (and away-from-home access) | the QR code on the desktop, `#pair=<code>` | `pairing.spec.ts` | [pairing.md](pairing.md) |
| Play on your phone (first run's first step, the main menu's reminder) | first visit on a desktop; the menu with no phone paired | `phone.spec.ts` | [phone.md](phone.md) |
| Board and Engine (keyboard play, Move Grades, Lines, Moves and Coach) | Main menu → the small Board link | `board.spec.ts`, `board-keyboard.spec.ts` | [board-and-engine.md](board-and-engine.md) |
| Why Question | the Coach panel or the Ask button on the phone Scoresheet | `board.spec.ts`, `review-draft.spec.ts` | [why-question.md](why-question.md) |
| First run and Player Profile | first visit after pairing; the profile icon in the header | `first-run.spec.ts` | [first-run-and-player-profile.md](first-run-and-player-profile.md) |
| Lesson (the four tracks, the Player's next Lesson) | Main menu → Learn → Lessons, or first run's `Start with the Lessons` | `lesson.spec.ts` | [lesson.md](lesson.md) |
| Puzzle (Hint, then Show the solution) | Main menu → Learn → Puzzles, or the end of a Lesson | `puzzles.spec.ts` | [puzzles.md](puzzles.md) |
| Imported Game | Main menu → Review your games, Import your games or Import more | `imported-game.spec.ts` | [imported-game.md](imported-game.md) |
| Second look | Main menu → Review your games → Practise under Second look | `second-look.spec.ts` | [second-look.md](second-look.md) |
| Scoresheet | Review your games → Review or Open Review, Latest game, a sample Review or the end of an Engine Game | `scoresheet.spec.ts`, `review-draft.spec.ts` | [scoresheet.md](scoresheet.md) |
| Review (grading, overview and key moments) | Start the Review, then Review options → Review notes | `imported-game.spec.ts`, `first-run.spec.ts` | [review.md](review.md) |
| Engine Game, with Hints, Live Coaching and looking back | Main menu → Play a game | `engine-game.spec.ts` | [engine-game.md](engine-game.md) |
| Exploring a position (variations, Back to the game) | a move on the Review board, a complete Lesson's, a finished Puzzle's or Engine Game's, an Engine Game's earlier position during play, or the Board after stepping back or from an Engine line | `explore.spec.ts` | [explore.md](explore.md) |
| Offline mode | any screen while the desktop is unreachable | `offline.spec.ts` | [offline-mode.md](offline-mode.md) |

The seed (`packages/backend/src/verify/seed.ts`): `default` is a casual-level Player with Goals, a
paired phone and one Imported Game (game 1, an Italian Game, the Player as White, with four key moments for White:
11. Bxf7+ and 12. Bg5 graded Mistake, 18. d5 and 24. Bxc5 graded Inaccuracy, and one other standout move, Black's
9… d5, the only good move there; the fake Coach has a recorded overview of the game). `empty` is a fresh
install (with first run done, `#/menu` shows the menu with no games). `no-phone` is `default`
without the phone, so the main menu asks the Player to pair one.
