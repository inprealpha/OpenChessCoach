<!-- A PR merges on evidence from the running app, not on a claim that it is done (ADR 0006).
Run `npm run verify:local` and attach the evidence below; hosted AI Verdict is retired (ADR 0013). -->

## What changed

<!-- Before: what a Player saw. After: what they see now. -->

Closes #

## Done means

<!-- Copy the ticket's "Done means" checks and tick each one you proved below. An unticked check
gets the unproven label, and a PR that closes no issue gets the no-spec label. -->

- [ ]

## How this was made

<!-- The main model and the tool it ran in (for example "Made with Claude Opus 5.5 in Claude Code (cloud)"),
or "Made by hand". Never guess the model: write the one you are running as.
Tick each way the change was tested; every ticked box needs its proof in Evidence below.
"Not tested" is required: say what you left out, or "nothing".
A PR without these gets the no-testing-record label. -->

Made with

Tested with:
- [ ] Automated tests: `npm run verify:local` (`npm test`, fake-Coach protocol check, Player journeys, and verify-mode doctor)
- [ ] Verify mode with the fake Coach, driven by the agent (`coachctl`, Playwright)
- [ ] Optional local real-Coach check (`node scripts/real-coach-check.ts --provider auto [--post]`, when a local provider is configured)
- [ ] Used by hand in the running app (where: desktop browser, phone, InstaBox preview)

Not tested:

## Evidence

<!--
Proof from the running app, following .claude/skills/verify/SKILL.md:
- the commands you ran (npm run verify, coachctl ...) and their JSON output;
- screenshots or accessibility snapshots from evidence/<runId>/;
- database readback (coachctl db get <table>) for any side effect;
- the Player journeys and tests you added or ran;
- for a change to what a Player sees, the checklist at the end of docs/design/interface-guidelines.md,
  ticked at desktop and phone sizes.
A PR with nothing here gets the no-evidence label.
-->

## Review notes

<!-- Anything the owner should look at: protected paths touched, Coach changes (GitHub tries the
optional real-Coach check first; if it couldn't run, run and post it locally with OpenCode, Claude Code,
Codex, or Pi via `node scripts/real-coach-check.ts --provider auto --post`), deviations from the ticket,
follow-ups. When the owner corrected you, list each lesson and where you encoded it: the code's structure,
a lint or test, or prose. -->

<!-- Preview (.claude/skills/sandbox/SKILL.md): to ask for one, add a line "Preview: on" outside this
comment, or the "preview" label. Optional lines: "Preview seed: empty" (or many-games, no-phone), and
"Preview coach: real" when the Coach is the change (it spends the owner's Claude usage). -->

<!-- New or changed Lesson text (data/lesson-sources/): say who compared it with the owner's books
and found no copied or closely followed wording, examples or order (ADR 0012). -->
