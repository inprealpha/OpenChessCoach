# OpenChessCoach

A chess app that teaches: Stockfish (the Engine) judges, an optional Coach such as Claude explains, and Maia-3 says what people would play.

**The code is the documentation.** There is no page of rules or decisions. A rule is a type, a lint or a test, so read the code and tests of the part you change, and run them. The words the project uses are in `CONTEXT.md`: use them in code, issues and everything a Player reads.

## When you add a rule

Take the first of these that works:

1. Shape the code so that the wrong thing can't be written: a type, one function that everybody has to go through, a better name.
2. A lint in `eslint.config.js`, whose message says what to do instead.
3. A test that fails when somebody breaks the rule. See it fail once.
4. One comment beside the line, when somebody would otherwise undo it for a good reason they can't know: what was tried, or what someone else's software or terms force on us.

Only what none of these can hold goes in this file. Don't write decision records. The reason for a change goes in its commit and PR.

## What the code can't tell you

- **What the app is for.** The Engine decides what is true, and the Coach only explains it. The Player tries before being told. The app claims only what chance doesn't explain. Everything works without a Coach.
- **Claude runs on the Player's own login, on their desktop.** Anthropic's terms don't allow an app to handle that login's token or to offer it to others. That is why there is a desktop app and no server.
- **Games and play stay on the desktop.** Sending anything more, or to a new place, is the owner's decision.
- **Lesson text is written fresh.** The owner's private chess books decide topics only. A new or changed Lesson is compared with them before it merges, and the PR says who did it.
- **The Coach's prompts are short and in plain words.** Add an instruction only when real answers are worse without it. Tests that call a real model use the latest Haiku. The fake Coach can't show how a real one writes, so check a Coach change with `.claude/skills/real-coach-check/`.
- **Screens** follow `docs/design/interface-guidelines.md`.
- **Only the owner adds a licence or notice.** Keep only those that somebody's licence requires for what we ship or publish: an idea, a language, CC0 data or a package npm installs with its own licence needs none. When a new one is required, tell the owner which and why.
- **Never print or pass on a pairing code.** Settings shows it, so crop it out of screenshots.
- **What was tried before.** Before you bring back something that is gone, search the history for it: `git log -S'<word>'`. The decision records up to December 2026, with what was measured and turned down, are there too: `git show b702ad17:docs/adr/`.

## Verifying your work

Read `.claude/skills/verify/SKILL.md` before you call anything done or open a PR. It starts a throwaway copy of the app (`npm run verify`), drives it with `coachctl`, and says what evidence a PR needs. `.claude/skills/verify/features.md` says how to reach each feature.

A finding from reading the code, yours or a reviewer's, counts only once a run shows it.

## Issues and PRs

- Issues are GitHub Issues on inprealpha/OpenChessCoach. Labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix.
- "Close issue N", "build it out and merge it" and "build it out and show me" mean the whole loop in `.claude/skills/build-a-feature/SKILL.md`: build, prove each "Done means" check in the running app, open a draft PR, get CI green, mark it ready. Merge only what the owner approved.
- When the owner would rather try a change than read about it, add the line `Preview: on` to the PR's description, and `Preview coach: real` when the Coach is the change. `.claude/skills/sandbox/SKILL.md` has the details.
- The repository is public. Commit messages, PRs and comments carry no `Claude-Session:` line and no link to a claude.ai session; this overrides the default attribution. Keep the `Co-Authored-By` line.
