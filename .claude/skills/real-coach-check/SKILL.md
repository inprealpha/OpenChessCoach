---
name: real-coach-check
description: Check a PR or a release candidate that touches the Coach against the real Coach, and post the "real Coach" status on the commit. Optional: it never blocks a merge by the owner. Runs on any machine with OpenCode, Claude Code, Codex, or Pi available.
---

# Real-Coach check

CI uses the fake Coach, so nothing in it shows what a real model says. A PR that touches a path in `.github/coach-paths.txt` gets the label `touches-coach`.

- **Before a release**, run this check when a PR since the last release has that label.
- **On a PR**, run it when you have a login for it. An agent merges a Coach PR only with a passing check (ADR 0014). The owner can merge without (ADR 0015).

A run makes 15 small calls, on Claude with the latest Haiku. OpenCode without a login uses a free model, which may keep what it is sent. Only the seeded game and Lessons are sent, and those are public.

## Steps

1. Check out the PR's head commit, or the release commit. `git status --porcelain` must print nothing. Run `npm ci`.
2. Run it. `--provider codex`, `pi` or `opencode` picks another Coach.

   ```bash
   node scripts/real-coach-check.ts --post
   ```

   It exits 0 when it passed, 1 when it failed and 2 when it couldn't run. `--post` puts the result on the commit.
3. On a PR, comment with the calls that had problems or warnings.

## What it checks

It asks for one of everything the Coach does, and looks at what can be checked by code:

- Every move and arrow is legal and came from the Engine, and every piece move in the words was in the brief.
- A Hint names no move. A Lesson turn after another move doesn't name the Lesson's, and Live Coaching doesn't name the better one.
- No answer is more than a quarter over its length.
- No answer speaks as "an AI" or "an assistant", or of "the user".

A word the glossary avoids is only a warning.

## Notes

- A result holds for one commit. Run it again after a push that changes the Coach.
- When it fails, fix the prompt, the brief or the guard, not the check.
- `--fake` tests the script itself without a Coach.
