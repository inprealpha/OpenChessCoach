## Agent skills

### Issue tracker

Issues live in GitHub Issues on inprealpha/OpenChessCoach. See `docs/agents/issue-tracker.md`.

### Triage labels

The default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Rules and what enforces them

A rule that only lives in a document gets broken. When agents repeat a mistake, turn it into a check: architecture first, then types, then a lint or test, docs last.

| Rule | Enforced by |
| --- | --- |
| Nobody without the pairing code reaches the backend, on the LAN or through the tunnel, the model a phone keeps included (ADR 0001) | `packages/backend/test/pairing.test.ts`, `e2e/journeys/pairing.spec.ts`, `coachctl doctor` (pairing-guard) |
| The Engine judges, the Coach explains: Coach moves not in the Engine's output are stripped (ADR 0002) | `packages/shared/test/coach.test.ts`, `packages/backend/test/coach.test.ts`, `scripts/real-coach-check.ts` |
| Move Grades follow the Lichess formula on real positions (ADR 0002) | `packages/shared/test/grader.test.ts` (golden tests) |
| A Review's overview names only moves its brief lists from the Engine's grades: the key moments with their better moves, and the standout moves (both sides' Mistakes and Blunders, and Best moves where every other move was much worse); there is no Move Grade above Best (ADR 0002) | `packages/shared/test/key-moments.test.ts` (golden tests), `packages/shared/test/coach.test.ts` (the guard), `packages/backend/test/games.test.ts` |
| Every fact in a Coach brief is true on the board and confirmed by an Engine line; quiet moves get no tactical claims (ADR 0009) | `packages/shared/test/explain.test.ts` (golden tests on Lichess puzzles and real games) |
| The Coach picks the main reason from the facts: a move made in check is told as the answer to it, and a move that stops guarding a piece names that as the cause (ADR 0009) | `packages/shared/test/explain.test.ts`, `packages/backend/test/coach.test.ts` |
| Second chances come only from the Player's own games, their Mistakes, Blunders and the positions they held, are found with no Coach call, never say what was played before the Player answers, and any move graded Best or Good solves one (ADR 0016) | `packages/backend/test/second-chances.test.ts`, `packages/shared/test/second-chance.test.ts`, `e2e/journeys/second-chances.spec.ts` |
| A second chance tried away from the desktop is chosen and answered as the desktop would, and the desktop grades it again and counts it once, in the order it was made (ADR 0007, ADR 0016) | `packages/backend/test/second-chances.test.ts`, `packages/shared/test/second-chance.test.ts` (`settle`), `e2e/journeys/second-chances.spec.ts` |
| Games arrive by themselves only from the account the Player linked; a site that fails or limits requests is never mentioned and is asked less often, a game still being played never comes in, and a result the Player corrected is never undone | `packages/backend/test/new-games.test.ts`, `e2e/journeys/new-games.spec.ts` |
| A mistake whose answer the Player has read in the Review is never offered as new that day, and reading it counts neither for nor against them (ADR 0017) | `packages/backend/test/second-chances.test.ts`, `packages/shared/test/second-chance.test.ts`, `e2e/journeys/second-chances.spec.ts` |
| Trying a game's mistakes before its Review never links to the Review until the last one is done (ADR 0017) | `e2e/journeys/second-chances.spec.ts` |
| A second chance never says whether the Player went wrong or held, until they have answered; a held one is offered only among mistakes, and the answer is there only after a move (ADR 0019) | `packages/backend/test/second-chances.test.ts`, `packages/shared/test/second-chance.test.ts`, `e2e/journeys/second-chances.spec.ts` |
| Why a second chance failed is said only from facts the board and the Engine's line confirm: an even trade is no loss, a check alone is no reason, and a threat the best move allows too is left out (ADR 0016) | `packages/web/test/reasons.test.ts`, `packages/backend/test/second-chance-why.test.ts` |
| A mistake in a Review says why it fails without the Coach, from facts the board and the Engine's line confirm; where they show none it names the reply, and the Coach's own explanation comes first (ADR 0016) | `packages/web/test/reasons.test.ts` (`explainMove`), `packages/backend/test/games.test.ts` (`review.points`), `e2e/journeys/scoresheet.spec.ts` |
| A Review is saved and opens once it is graded: the Coach writes one part at a time, for what the Player opens and the next one ahead; a part that fails loses nothing else, and what is being read is never swapped (ADR 0021) | `packages/backend/test/games.test.ts`, `packages/backend/test/local-review.test.ts`, `packages/web/test/coach-parts.test.ts`, `e2e/journeys/review-words.spec.ts` |
| The app names no weakness from a few games, and says a Player makes fewer or more mistakes only when chance doesn't explain it (ADR 0016) | `packages/shared/test/second-chance.test.ts` (`mistakeTrend`); Player-facing text: only this file |
| The Engine runs in the browser for play and on the desktop for everything the Coach touches (ADR 0007) | Architecture: the backend's `EngineService` computes every Coach fact; `e2e/journeys/offline.spec.ts` still plays with the desktop down |
| A rated opponent's moves come from Maia-3, on this device or else on the desktop, never from a language model; without it the browser's Engine plays on, and the start form says so (ADR 0018, ADR 0020) | `packages/backend/test/opponent.test.ts`, `e2e/journeys/engine-game.spec.ts`, `e2e/journeys/offline.spec.ts` |
| Opponent strengths are set by measurement: a change is measured again against real moves and simulated players (ADR 0018) | Only this file and `docs/research/human-opponent.md`, which says how |
| "Play on from here" shows only on a second chance solved while winning, and its game keeps the original game's moves out of its record (ADR 0018) | `packages/web/test/play-on.test.ts`, `packages/backend/test/games.test.ts`, `e2e/journeys/second-chances.spec.ts` |
| The backend ignores Engine facts a client sends (ADR 0007) | `packages/backend/test/coach.test.ts` (forged-facts test) |
| Coach briefs stay within their size budget, replies within their length (ADR 0004) | `packages/shared/test/coach.test.ts`, `scripts/real-coach-check.ts` |
| Lesson lines are legal, every Lesson position comes from open data and names its source, and a Lesson text without a credit keeps no wording from the earlier Wikibooks and Wikipedia texts (ADR 0005, ADR 0012) | `packages/shared/test/content.test.ts` (`keptOpenText` against `data/open-texts.json`), `node data-prep/lessons.ts` |
| Every Lesson has a track, a level, a learning goal and prior knowledge naming earlier Lessons, and every part a one-line key idea that names none of the moves it asks for, openings included; the catalogue follows the course order (ADR 0012) | `packages/shared/test/content.test.ts`, `node data-prep/lessons.ts` |
| Every Coach call during a Lesson carries its learning goal and the current key idea, within the brief's budget (ADR 0012) | `packages/shared/test/coach.test.ts`, `packages/backend/test/coach.test.ts`, `e2e/journeys/lesson.spec.ts` |
| After a move that isn't the Lesson's, the Coach's brief never names the Lesson's move (ADR 0012) | `packages/backend/test/lesson-kept-back.test.ts` (every decision of every Lesson), `packages/shared/test/coach.test.ts` |
| Live Coaching says what a Mistake allows and never the better move: the brief leaves it out, and only `Show me` or `Carry on` names it, with no Coach call; without a Coach it does the same from checked facts (ADR 0009) | `packages/shared/test/coach.test.ts` (every Mistake and Blunder of the golden games), `packages/web/test/reasons.test.ts` (`whatItAllows`), `e2e/journeys/engine-game.spec.ts`, `scripts/real-coach-check.ts` |
| Nothing in Learn is locked; the suggested next Lesson follows the Player's progress and each Lesson's prior knowledge (ADR 0012) | `packages/shared/test/course.test.ts`, `e2e/journeys/lesson.spec.ts` |
| Lesson text is written fresh: new or changed Lessons are compared with the owner's private books before merging (ADR 0012) | Only this file and `.github/pull_request_template.md`: the books are not in the repository, so a reviewer with access compares them |
| Every move a Lesson asks for is graded Best or Good (ADR 0008, ADR 0012) | `packages/backend/test/lesson-engine-1.test.ts` and `lesson-engine-2.test.ts` (verify mode's depth, half of the Lessons each), `data-prep/engine-check.ts` (both depths); in CI, the deep check on the moves a PR adds: depth 22 with headroom below an Inaccuracy, and the tablebase in endgames (`data-prep/deep-check.ts`, `scripts/test/deep-check.test.ts`) |
| The built Lesson data matches its sources | `.github/workflows/ci.yml` (rebuilds `data/lessons/` and fails on any difference) |
| PRs merge on evidence from the running app (ADR 0006) | `.github/pull_request_template.md`, the `no-evidence` label (`scripts/pr-description.ts`), `.claude/skills/verify/` |
| Every PR says which model made it, how it was tested and what wasn't; every ticked testing method has its proof in the Evidence section (ADR 0006) | `.github/pull_request_template.md`, the `no-testing-record` label (`scripts/pr-description.ts`, `scripts/test/pr-description.test.ts`), `.github/verdict-prompt.md` |
| An agent merges a PR only when the owner approved it (`merge-approved` on every issue it closes, with the owner's words quoted), CI passed, its record is complete, it touches no protected path, and nothing a requested Verdict or real-Coach check found is open; a Coach change also needs a passing real-Coach check; everything else waits for the owner (ADR 0014, ADR 0015) | `scripts/pr-description.ts --may-merge` (`scripts/test/pr-description.test.ts`), `.claude/skills/build-a-feature/` |
| Every PR names the issue it closes and proves every "Done means" check in its description | the `no-spec` and `unproven` labels (`scripts/pr-description.ts`, `scripts/test/pr-description.test.ts`) |
| Review findings count only when a run shows them; no rounds of agents reading the diff (ADR 0014) | Only this file and `.claude/skills/build-a-feature/SKILL.md` (section 5) |
| Nothing a PR needs to merge depends on an AI subscription: the Verdict and the real-Coach check run only when someone asks, and a run that couldn't judge never counts as a pass (ADR 0015) | `scripts/test/verdict.test.ts` (reads the workflows); `main`'s required checks are a GitHub setting (`docs/ci-providers.md`) |
| A requested Verdict comes from a judge that didn't write the PR and holds for one commit only; `FAIL` means a defect it reproduced (ADR 0013, ADR 0015) | `.github/workflows/verdict.yml`, `.github/verdict-prompt.md`, `scripts/run-judge.ts`, `scripts/ci-providers.ts`, `scripts/test/verdict.test.ts`, `scripts/test/ci-providers.test.ts` |
| Saved CI provider logins are checked weekly and open an issue when broken; when no CI provider works, a separate agent (not the PR author) runs the checks locally and posts the evidence (ADR 0013) | `.github/workflows/ci-provider-health.yml`, `scripts/check-ci-providers.ts`, `scripts/verdict.ts --local`, `docs/ci-providers.md` |
| The judge stays within its run limits (ADR 0013) | `.github/workflows/verdict.yml` (`MAX_RUNS_PER_PR`, `MAX_RUNS_PER_DAY`, `JUDGE_BUDGET_USD`) |
| Screens follow the interface guidelines: the board stays in view, every board that shows a position to learn from can be explored, the Ask box is docked beside the board, and one idea shows once | The guidelines' checklist in `docs/design/interface-guidelines.md`, which `.github/pull_request_template.md` and `.claude/skills/verify/SKILL.md` (section 4) ask every PR that changes what a Player sees to tick; otherwise only this file |
| A PR that changes what a Player sees embeds before and after screenshots inline, desktop and phone | `scripts/before-after.ts` makes the picture; otherwise only this file and `.claude/skills/verify/SKILL.md` (section 4) |
| Verify mode is deterministic: same position, same evaluation and Move Grades (ADR 0006) | `e2e/journeys/board.spec.ts` |
| Player-facing text uses the glossary, not its avoided terms (`CONTEXT.md`) | `scripts/glossary-lint.ts` in `npm run lint`; Lesson text: `packages/shared/test/content.test.ts` |
| Maia-3 gives the same moves as the original model on the desktop, and chances within a percent of it on a phone (ADR 0011, ADR 0020) | `packages/backend/test/tempting-moves.test.ts` (408 positions, when the model file is on the machine), `packages/shared/test/maia.test.ts` (the arithmetic, against ONNX Runtime with made-up weights) |
| The built copy of Maia-3's fast routine matches its source (ADR 0020) | `packages/shared/test/maia.test.ts` (compiles `multiply.wat` again) |
| Tempting moves reach the Coach only as Engine-graded output, and only in Why Questions, Review moments and (from Maia-3) Hints (ADR 0011) | `packages/backend/test/tempting-moves.test.ts` |
| Players on the Wi-Fi and through the tunnel are offered the app's source, as the Maia-3 model's AGPL asks (ADR 0011) | `e2e/journeys/menu.spec.ts` (the Settings source link), `THIRD_PARTY_NOTICES.md` |
| The owner reviews changes to protected paths | `.github/protected-paths.txt` → `CODEOWNERS` (`npm run check:paths`) and the `protected-path` label |
| Coach changes are checked against the real Coach before a release; the check never blocks a merge by the owner (ADR 0015) | `.github/coach-paths.txt` and the `touches-coach` label show which PRs; otherwise only this file and `.claude/skills/real-coach-check/` |
| Tests that call a real model use the latest Haiku (the `haiku` alias), never the app's per-job models | `scripts/test/real-coach-check.test.ts` (`CHECK_MODEL`) |
| The main journeys, tagged `@browsers`, pass at iPhone size in WebKit, which every iPhone browser uses, and in Firefox | `playwright.browsers.config.ts` (`npm run test:browsers`), `.github/workflows/ci.yml` |
| Typecheck, lint, tests, Player journeys and the build pass on every PR; the journeys are skipped only when every changed file is one the app and the journeys can't read, and a part that failed or didn't run never shows as a pass | `.github/workflows/ci.yml`, `scripts/journeys-needed.ts`, `scripts/test/ci-workflow.test.ts` |
| A preview's pairing code never reaches a public log, a PR or a comment (ADR 0001) | `scripts/test/sandbox.test.ts` (`instabox.sh` in GitHub Actions mode, against a fake CLI) |
| A preview runs the branch's code inside a bubble that can't see the box's home folder, temp folder, Secrets or other programs, can't reach Docker, and has none of the user's extra groups | `scripts/sandbox/preview.sh --sandbox` (bubblewrap) checks itself before the branch's code runs; `scripts/test/sandbox.test.ts` runs that check on CI's runner, whose user is in the docker group |
| Work is verified in the running app before it is called done | Only this file and `.claude/skills/verify/SKILL.md`: read the skill before you open a PR |
| Commits, PRs and comments carry no links to Claude sessions | Only this file (see below) |

## Verifying your work

Read `.claude/skills/verify/SKILL.md` before calling anything done: it launches a disposable copy of the app (`npm run verify`), drives it with `coachctl`, and says what evidence a PR needs. Every PR that changes what a Player sees embeds, for each changed screen, a heading and one before-and-after picture, desktop and phone, inline in its description; section 4 of the skill says how to capture, upload and embed them. The feature map in `.claude/skills/verify/features/` says what proves each Player-facing feature works.

## Previews

When the owner would rather try a change than read about it (a screen, a flow, a Coach reply), ask
for a preview: push the branch and add a line `Preview: on` to the PR's description, plus
`Preview coach: real` when the Coach is the change. Where the repository has previews set up, the
owner gets a link on their phone; where it doesn't, a comment on the PR says so, and screenshots
show the change instead. Never ask for, print or pass on a preview's pairing code. The sandbox skill
(`.claude/skills/sandbox/SKILL.md`) has the details.

## Closing an issue

"Close issue N" means the whole loop, not only the code:

1. Think: read the issue, `CONTEXT.md` and the ADRs it names.
2. Implement it on a branch, with its tests.
3. Prove every "Done means" check in the running app (the verify skill). Review only what a run can show: act on a review finding, yours or the `code-review` skill's, only after a run confirms it (ADR 0014).
4. Open the PR as a draft. Read CI and fix, until the evidence is complete and CI is green.
5. Mark the PR ready for review. Nothing else has to run. Ask for a Verdict (comment `/verdict`) only when the owner wants one: it costs their AI limits (ADR 0015).
6. The owner merges by hand (ADR 0006), unless the owner approved the merge: then follow section 8 of the `build-a-feature` skill (ADR 0014).

## Building a feature

When the owner says to go ahead with a feature you discussed ("build it out and merge it", "build it out and show me"), follow `.claude/skills/build-a-feature/SKILL.md`. The owner's words pick the track: merge once proven, or show a running copy first and merge only when the owner says so. When the words are unclear, show first.

## Commits and PRs

The repository is public. Commit messages, PR descriptions and GitHub comments carry no `Claude-Session:` line and no link to a claude.ai session; this overrides the default attribution. Keep the `Co-Authored-By` line.
