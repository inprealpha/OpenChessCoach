## Where things are

- Issues: GitHub Issues on inprealpha/OpenChessCoach (`docs/agents/issue-tracker.md`), with five triage labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix (`docs/agents/triage-labels.md`).
- Words and decisions: `CONTEXT.md` and `docs/adr/` at the root (`docs/agents/domain.md`).
- Every rule and the check that enforces it: `docs/agents/rules.md`. Read the part about what you change, and add yours there in one plain sentence.

## Rules that shape a design

- **Stockfish decides what is true, the Coach only explains.** Coach moves and facts come from the Engine's output, and quiet moves get no tactical claims (ADR 0002, ADR 0009).
- **The Engine runs in the browser for play and on the desktop for everything the Coach touches.** The desktop ignores Engine facts a client sends, and play works with the desktop down (ADR 0007).
- **The Player tries before being told.** A second chance, Live Coaching and a Lesson keep the better move back until the Player has tried or asks (ADR 0012, ADR 0016, ADR 0017).
- **The app claims only what chance doesn't explain.** No weakness is named from a few games (ADR 0016).
- **Everything works without a Coach**, and nothing a PR needs to merge depends on an AI subscription (ADR 0015).
- **Nobody without the pairing code reaches the desktop**, on the Wi-Fi or through the tunnel (ADR 0001). Never ask for, print or pass on a preview's pairing code. Settings shows the code: crop it out of screenshots.

## Rules no check catches

- Player-facing text uses the words in `CONTEXT.md`. The lint finds only its avoided terms.
- Screens follow the checklist in `docs/design/interface-guidelines.md`: the board stays in view and can be explored, the Ask box is docked beside it, and one idea shows once.
- Lesson text is written fresh. New or changed Lessons are compared with the owner's private books before merging (ADR 0012).
- Opponent strengths are set by measurement, and measured again when they change (ADR 0018, `docs/research/human-opponent.md`).
- What is typical for a play question is measured with the app's own Engine, and measured again when the Engine, its depth or the Mistake threshold changes (ADR 0020, `docs/research/play-questions.md`).
- Tests that call a real model use the latest Haiku. Coach changes are checked against the real Coach before a release (`.claude/skills/real-coach-check/`).
- A review finding counts only when a run shows it. No rounds of agents reading the diff (ADR 0014).

## Verifying your work

Read `.claude/skills/verify/SKILL.md` before you call anything done or open a PR: it launches a disposable copy of the app (`npm run verify`), drives it with `coachctl`, and says what evidence a PR needs. A PR that changes what a Player sees has a before-and-after picture of each changed screen, desktop and phone, inline in its description (section 4). The feature map in `.claude/skills/verify/features.md` says how to reach and drive each feature.

## Writing for agents

Rules, skills, prompts and notes are in plain language that a person can read in one go: short sentences, one idea each. Write down only what the code, a test or a journey can't tell. When you add something, look for something to take out. `scripts/test/agent-docs.test.ts` holds the length of the main ones.

## Previews

When the owner would rather try a change than read about it (a screen, a flow, a Coach reply), ask
for a preview: push the branch and add a line `Preview: on` to the PR's description, plus
`Preview coach: real` when the Coach is the change. Where the repository has previews set up, the
owner gets a link on their phone; where it doesn't, a comment on the PR says so, and screenshots
show the change instead. The sandbox skill (`.claude/skills/sandbox/SKILL.md`) has the details.

## Closing an issue

"Close issue N" means the whole loop, not only the code:

1. Think: read the issue, `CONTEXT.md` and the ADRs it names.
2. Implement it on a branch, with its tests.
3. Prove every "Done means" check in the running app (the verify skill). Review only what a run can show: act on a review finding, yours or the `code-review` skill's, only after a run confirms it (ADR 0014).
4. Open the PR as a draft. Read CI and fix, until the evidence is complete and CI is green.
5. Mark the PR ready for review. Nothing else has to run (ADR 0015).
6. The owner merges by hand (ADR 0006), unless the owner approved the merge: then follow section 8 of the `build-a-feature` skill (ADR 0014).

## Building a feature

When the owner says to go ahead with a feature you discussed ("build it out and merge it", "build it out and show me"), follow `.claude/skills/build-a-feature/SKILL.md`. The owner's words pick the track: merge once proven, or show a running copy first and merge only when the owner says so. When the words are unclear, show first.

## Commits and PRs

The repository is public. Commit messages, PR descriptions and GitHub comments carry no `Claude-Session:` line and no link to a claude.ai session; this overrides the default attribution. Keep the `Co-Authored-By` line.
