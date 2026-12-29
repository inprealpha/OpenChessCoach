---
name: verify
description: Prove a change works in the running OpenChessCoach before calling it done. Launches a disposable verify-mode copy of the app, checks it is healthy, drives the feature you changed, captures evidence for the PR and cleans up. Use before opening or updating any PR.
---

# Verify a change in the running app

A PR merges on evidence from the running app, not on a claim that it is done. Follow the five sections in order. The words are in `CONTEXT.md`.

## Tests: once per commit

- **While working**, run only what you touched: `npx vitest run <test file>`, `npx playwright test e2e/journeys/<file>`, `npm run typecheck`.
- **Once, before pushing**, run everything. CI runs it again on the PR.

  ```bash
  npm run typecheck && npm run lint && npm test && npm run build -w @chess-coach/web && npm run test:journeys
  ```

- **Safari and Firefox:** CI runs the journeys tagged `@browsers` there. Run `npm run test:browsers` yourself when you change how a screen is drawn or what the browser's Engine does, and look at a WebKit screenshot: a drawing can be wrong while every journey passes.
- **The real Safari:** when you change what the keyboard, Safari's bars or a finger does on a phone, run the `Real Safari` workflow by hand (Actions). It uses the app on a small and a large simulated iPhone and on a Mac, and keeps pictures. Look at them: most faults there are seen, not caught.
- **Lesson data:** `node data-prep/lessons.ts`, then `node data-prep/engine-check.ts <ids you changed>`.
- A change to docs or comments alone needs none of this again.
- Read the one failure you need, not whole logs.

## 1. Launch

```bash
npm run build -w @chess-coach/web      # after each change to the web app
npm run verify                         # or: npm run verify -- --seed empty   (or many-games)
```

It prints JSON once the app is ready: `url`, `pairUrl`, `evidenceDir` and more. Each run has its own port and its own temporary data, so it never touches the owner's app. With several runs, pass `--run <runId>` to every later command.

What is different in verify mode:

- **A fake Coach** answers at once from templates, keeps every brief it gets, and can be told what to say next (`coachctl coach script`).
- **The Engine searches at a fixed depth**, so a position always gets the same grade. The desktop's results are remembered between runs. `--fresh-engine` searches again.
- **The clock stands still** until `coachctl clock --set` or `--advance`.
- **Lichess and chess.com** answer from `packages/backend/recordings/sites.json`, and the tunnel is pretend.

## 2. Doctor

```bash
npm run -s coachctl -- doctor
```

It says whether this copy is healthy, and what to run for each check that fails. Results from an unhealthy copy mean nothing.

## 3. Drive

Read the part of the [feature map](features.md) about what you changed. "The page loaded" proves nothing. A database row, a Move Grade or a list of key moments does.

| Changed | Drive with |
| --- | --- |
| What the desktop decides: grades, days, saved rows, briefs | `coachctl` |
| Anything a Player sees or presses | the browser |

`coachctl` prints JSON, and every command has `--help`:

```bash
C="npm run -s coachctl --"
$C play --moves "e4 Nf3 Bc4" --resign        # an Engine Game
$C import-pgn --file game.pgn --side white   # an Imported Game
$C review --game 1                           # a Review
$C ask-why --fen "<fen>" --move Nf3          # a Why Question
$C request chances.next --body '{"more":true}'   # anything in packages/shared/src/protocol.ts
$C db get games --where source=pgn           # read a table
$C screenshot --route "#/review/1" --width 390 --height 844
$C snapshot --route "#/games"                # the accessibility tree
```

In the browser, open `pairUrl` first, then find things by their accessible name: a square is a button like `e2, white pawn` or `e4, empty`. The journeys in `e2e/journeys/` show every feature driven this way.

**Second chances over weeks.** Play a month of days on `main` and on your branch, and compare. It takes two to three minutes the first time.

```bash
curl -H 'Accept: application/x-chess-pgn' -o games.pgn "https://lichess.org/api/games/user/<name>?max=70"
npm run verify -- --seed empty
$C days --file games.pgn --names <name> --days 30   # n: new, b: came back, s: stands in for one found twice, and what is left waiting
```

**Then try to break it:** nothing there yet, far too much, the same press twice, Back or a reload halfway, the desktop gone, the Coach off or at its limit, Black's side, a day later. Undo your change once and see the check fail: one that can't fail proves nothing.

**A Player-facing change** changes its journey too. When the seed can't show it, extend `packages/backend/src/verify/seed.ts` instead of weakening the journey. Add to the feature map only what a journey can't tell.

**Before a release**, walk the feature map in the real app (`npm start`, a data folder of its own, a real player's games) at desktop and iPhone size, and look at each screen. Journeys don't notice what is ugly, slow or badly said.

## 4. Evidence

Everything goes in `evidence/<runId>/`, which cleanup keeps. The PR's Evidence section gets:

- the commands you ran and the part of their output that proves the point;
- the rows you read back from the database;
- the journeys you added or ran, with their result;
- for a changed screen, the ticked checklist from `docs/design/interface-guidelines.md`.

Copy the issue's "Done means" checks into the PR and tick each one you proved. Fill in the template's "How this was made":

- **Made with:** the model you are and the tool you ran in, never a guess and never a link to a session.
- **Tested with:** only what you did. "Used by hand" means by a person.
- **Not tested:** what you left out, such as the real Coach or a real phone, or "nothing".

If you touched a path in `.github/coach-paths.txt`, the fake Coach doesn't show what a real one says. Run `.claude/skills/real-coach-check/` when you have a login for it, or say under "Not tested" that you didn't.

### Before and after pictures

A PR that changes what a Player sees shows each changed screen in its description, before on the left and after on the right. The owner reviews on GitHub, so a link to a folder doesn't count.

1. Screenshot each changed screen on your branch, at 1280 × 800 and 390 × 844.
2. Do the same on the PR's base branch, in a second worktree (`git worktree add --detach <dir> origin/<base>`).
3. Join them: `node scripts/before-after.ts <before.png> <after.png> <out.png>`. For a new screen the before is `-`.
4. Push the pictures to an orphan branch named `pr-<number>-evidence`, which is never merged. The owner allows this one push outside your PR branch.
5. Put them in the Evidence section under a `###` heading per screen, by the commit: `![Board after 1. e4](https://github.com/<owner>/<repo>/raw/<sha>/board.png)`. Phone pictures go in one `<details>` block below.

### Draft first

Open the PR as a draft. Mark it ready when the evidence is complete and CI is green.

## 5. Clean up

```bash
npm run -s coachctl -- cleanup               # every verify-mode run, or --run <runId>
```

It stops only processes that belong to a run, and keeps the evidence. Never kill processes by pattern (`pkill -f node`).

A run's log is `.verify/runs/<runId>.log`. When something is wrong with a run, build the web app again and start a fresh one.
