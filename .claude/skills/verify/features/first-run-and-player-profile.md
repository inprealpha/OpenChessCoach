# First run and Player Profile

A fresh install asks where the Player plays online. The rating there gives their level. A Player who
doesn't play online picks a level. The Player Profile shows how often they go wrong,
answers questions about their play and keeps their Lesson and Puzzle results. Nothing the Coach
concludes about them is kept.

**Reached from:** the first visit after pairing on an empty install (`npm run verify -- --seed
empty`). Later use the header's `Player Profile` icon (`#/profile`) and `Settings` cog (`#/settings`).
On the phone Scoresheet both are under `Review options`.

## Sub-features

- Welcome screen ("Welcome to OpenChessCoach"), first "Where do you play?": Lichess or chess.com and `Your
  username there`. `Find my games` links the account, takes the level from its rating and starts
  bringing in the games. `I don’t play online` leads to the levels, and `I play on Lichess
  or chess.com` back. Each level names the online band it stands for ("Under 1400", "1400 to 1799",
  "1800 and above"). On a desktop with no phone paired, the phone comes second ("Step 2 of 2",
  `phone.md`), under the rating found and how many games are in.
- "Start here" names the first Lesson for the level picked (Attack and defence for a beginner,
  Candidate moves and thinking ahead for casual or club), from `suggestNext` in
  `packages/shared/src/content/course.ts`.
- At 320 × 568, 393 × 659 and 1280 × 800 both buttons fit below the levels. `Start with this Lesson`
  opens the Lesson named, at the top; `Skip to the main menu` saves the level too.
- An unknown username shows its error under `Your username there`, which takes the focus with
  `aria-invalid="true"`, and nothing is saved. When the site is limiting requests or down, `Carry on`
  leads to the levels, and the rating and games come later by themselves (`new-games.spec.ts`).
- Profile: the region `Level and account` with `Edit level and account`; while no
  account is linked, "Account: not linked" and `Link an account`, which opens the form at `Site`.
  The form's group `Your online account` links, changes or removes (Site `None`) a Lichess or
  chess.com account in the same one update as the level: an unknown username, or one in a
  format no site allows ("Magnus Carlsen", an email address), shows its error under `Username`,
  which takes the focus with `aria-invalid="true"`, and nothing is saved; a linked account fills
  the game list's import by username, also after a reload on `#/games` (unless the Player has
  already picked a Site or typed a Username there). While the desktop asks the site, Save reads
  `Checking Lichess…` (or `Checking chess.com…`) and Save and Cancel are disabled: once asked,
  the desktop can't be called back. Other refusals show beside Save, such as "Not saved: your
  desktop can’t be reached right now. Save again once it’s back."; the desktop saves nothing
  from a connection that has closed, so a save the app gave up on never lands later.
- A linked rating gives the level: the Profile reads "(from your rating)" beside it, the button
  is `Edit account`, and the form asks for a level only with no rating to go by.
- Profile: the region `Lesson progress` (only the Lessons started, then "N
  more Lessons to try" or "No Lessons started yet." with `Browse the Lessons`; "No Puzzles tried
  yet." until one is).
- Profile: the region `Questions about your play` (`play-questions.md`).
- Settings shows what came of a change ("Saved.", an error) in the card where it was made.
- With the Coach off and one signed in on the desktop, first run asks `Talk to a Coach` after the
  level and before the phone: `Use Claude`, `Not now` (`coach-setup.spec.ts`). With none signed in it
  isn't asked. Settings' `Check again` finds one signed in to since, without a restart.
- A copy started with `--background`, from the installer or from its icon has `Stop the app` in
  Settings on the desktop. Without that, Ctrl+C in its terminal stops it.
- On a clean production launch, confirm coaching starts off. Explicit `--coach off` skips
  provider discovery. Maia-3 downloads either way: rated opponents play by it. Check the account, usage and data-sharing
  information before choosing a service. Verify mode uses a simulated Coach by default.
- With Claude selected, `Coach quality` lists `Thrifty`, `Balanced` and `Best (recommended)`, the
  default, with their relative usage and models. It is the one choice about models: Haiku for
  everything on Thrifty; Sonnet or Opus for Reviews, Why Questions and Lessons on Balanced or Best,
  where the Coach may also ask the Engine (`why-question.md`), and Haiku for Hints and Live Coaching.
  The other Coaches run on their own default model, so they have no such card. An install from before
  this, with a model for each job, gets the closest quality (`settings.test.ts`).
- `Local move predictions` shows only when Maia-3 failed, with `Retry Maia-3`.

## Drive

Browser on an `empty` run: open `pairUrl`, pick Lichess, type `CoachVerify`, `Find my games`, `I’ll do it
later` on the phone step. Then `$C db get profile`. On another, `I don’t play online`, pick a level,
`Start with this Lesson`, `I’ll do it later`.

Coach quality, on a `default` run: `#/settings`, pick `Balanced`, then `$C db get settings`.

## Proof

- `profile` row: `onboarded: 1`; `rating: 1612` for Lichess `CoachVerify` (1488 for chess.com
  `coachverify`) (`profile.get` then has `level: casual`), or the chosen level.
- After a Review, the Profile's headings are Your rating, Your mistakes, Questions about your play and
  Lesson progress, and at 390px it has no horizontal scroll.
- After `NoSuchPlayer`, the `profile` row still has `onboarded: 0`; after `I don’t play online`, Skip
  reaches the main menu.
- From the Player Profile (`default` seed): linking Lichess `CoachVerify` writes `rating: 1612,
  rating_site: lichess, rating_username: CoachVerify`; changing it to chess.com `coachverify` writes
  `rating: 1488, rating_site: chesscom`; `NoSuchPlayer` and `Magnus Carlsen` write nothing; Site None
  writes `rating`, `rating_site` and `rating_username` back to null (`first-run.spec.ts`,
  `games.test.ts`). A double press of Save asks the site once (`first-run.spec.ts`, with the site's
  answer held back). A save whose connection closed, during the lookup or in the same read as the
  message (a desktop waking from sleep), writes nothing (`games.test.ts`).
- After `Balanced`, the `settings` row `quality` is `"balanced"`, and no row is written for a setting the
  Player never changed (`settings.test.ts`, `first-run.spec.ts`).

## Gotchas

- Usernames answer from `packages/backend/recordings/sites.json`; `NoSuchPlayer` is the unknown one.
- The `default` seed is already onboarded, so the welcome screen never shows there.
