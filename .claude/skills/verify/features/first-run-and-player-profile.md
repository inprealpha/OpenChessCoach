# First run and Player Profile

A fresh install asks the Player's level, optionally reads their rating from Lichess or chess.com,
and saves Goals. The Player Profile shows how often they go wrong, answers questions about their
play and keeps their Lesson and Puzzle results. Nothing the Coach concludes about them is kept.

**Reached from:** the first visit after pairing on an empty install (`npm run verify -- --seed
empty`). Later use the header's `Player Profile` icon (`#/profile`) and `Settings` cog (`#/settings`).
On the phone Scoresheet both are under `Review options`.

## Sub-features

- Welcome screen ("Welcome to your chess Coach"): on a desktop with no phone paired, first the
  phone (`phone.md`), then ("Step 2 of 2") level, optional site username, Goals. Each level names
  the online band it stands for ("Online: rated under 1400.", "1400 to 1799", "1800 and above").
  "Start here" names the first Lesson for the level picked ("At your level, the first Lesson
  is Attack and defence." for a beginner, "Candidate moves and thinking ahead" for casual or club),
  from `suggestNext` in `packages/shared/src/content/course.ts`, which goes by the Player's band: a
  linked rating's band wins over the level picked.
- On a 320 px phone, enter a Goal, open `+ More ideas` and choose `+ Learn the Caro-Kann Defence`.
  `Add a Goal` focuses Goal 3. Removing it should keep the two previous Goals.
- At 320 × 568, 393 × 659 and 1280 × 800 both buttons fit below the levels, ahead of the optional fields.
  Without entering an account or Goal, choose `Start with the Lessons` to open `#/lessons` at
  the top. Repeat on another empty run, fill the optional fields and use the same buttons
  to save them and open Lessons or `Skip to the main menu`.
- An unknown username (or a site that is limiting requests) shows its error inside the group `Your
  online account (optional)`, under the `Username` box, which takes the focus with
  `aria-invalid="true"`; the error says the Player can set Site to None instead. Onboarding waits.
- Profile: the region `Level, account and Goals` with `Edit level, account and Goals`; while no
  account is linked, "Account: not linked" and `Link an account`, which opens the form at `Site`.
  The form's group `Your online account` links, changes or removes (Site `None`) a Lichess or
  chess.com account in the same one update as the level and Goals: an unknown username, or one in a
  format no site allows ("Magnus Carlsen", an email address), shows its error under `Username`,
  which takes the focus with `aria-invalid="true"`, and nothing is saved; a linked account fills
  the game list's import by username, also after a reload on `#/games` (unless the Player has
  already picked a Site or typed a Username there). While the desktop asks the site, Save reads
  `Checking Lichess…` (or `Checking chess.com…`) and Save and Cancel are disabled: once asked,
  the desktop can't be called back. Other refusals show beside Save, such as "Not saved: your
  desktop can’t be reached right now. Save again once it’s back."; the desktop saves nothing
  from a connection that has closed, so a save the app gave up on never lands later.
- Profile: the form's checkbox `Pitch each Review at the game’s rating`, next to `Level` and off by
  default (#33). With it on, the Profile reads "(Reviews follow the game’s rating when it has
  one)" beside the level, and a game whose record gives the reviewed side a rating (games from
  Lichess and chess.com) has its Review and Why Questions pitched at that rating's band, with
  Maia-3 given the game's ratings (see `review.md`).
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

Browser on an `empty` run: open `pairUrl`, `I’ll do it later` on the phone step, pick a level, type `CoachVerify` (Lichess), add a Goal,
`Start with the Lessons`. Then `$C db get profile`.

Coach quality, on a `default` run: `#/settings`, pick `Balanced`, then `$C db get settings`.

## Proof

- `profile` row: `onboarded: 1`, the chosen `level`, `rating: 1612` for Lichess `CoachVerify`
  (1488 for chess.com `coachverify`), and the Goals.
- After a Review, the Profile's headings are Goals, Your mistakes, Questions about your play and
  Lesson progress, and at 390px it has no horizontal scroll.
- After `NoSuchPlayer`, the `profile` row still has `onboarded: 0`; with Site set to None, Skip
  reaches the main menu.
- From the Player Profile (`default` seed): linking Lichess `CoachVerify` writes `rating: 1612,
  rating_site: lichess, rating_username: CoachVerify`; changing it to chess.com `coachverify` writes
  `rating: 1488, rating_site: chesscom`; `NoSuchPlayer` and `Magnus Carlsen` write nothing; Site None
  writes `rating`, `rating_site` and `rating_username` back to null (`first-run.spec.ts`,
  `games.test.ts`). A double press of Save asks the site once (`first-run.spec.ts`, with the site's
  answer held back). A save whose connection closed, during the lookup or in the same read as the
  message (a desktop waking from sleep), writes nothing (`games.test.ts`).
- With the game's rating on, the `profile` row has `level_from_games: 1`, and every Coach brief
  of game 1's Review has `level: "casual", rating: 1456` (White's rating in the seed's game) even
  with the level set to Club (`first-run.spec.ts`, `game-pitch.test.ts`).
- After `Balanced`, the `settings` row `quality` is `"balanced"`, and no row is written for a setting the
  Player never changed (`settings.test.ts`, `first-run.spec.ts`).

## Gotchas

- Usernames answer from `packages/backend/recordings/sites.json`; `NoSuchPlayer` is the unknown one.
- The `default` seed is already onboarded, so the welcome screen never shows there.
