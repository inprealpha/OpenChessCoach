---
name: build-a-feature
description: Build a feature the owner has discussed and agreed, from "go ahead" to a proven PR, and merge it when the owner approved the merge. Use when the owner says to go ahead with a feature you discussed, such as "build it out and merge it" or "build it out and show me", and for the steps that "close issue N" shares with it.
---

# Build a feature

The owner wants to trust the result without reading the code (ADR 0006), and lets you merge what they approved (ADR 0014). So put the effort into running the change, not into reading it.

## 1. Pick the track from the owner's words

- **Build and merge:** "build it out and merge it", "merge it when it's done", "ship it".
- **Show me first:** "show me", "let me try it first", and anything else, such as a bare "go ahead".

Never merge on a guess.

## 2. Write down what was agreed

Create an issue from `.github/ISSUE_TEMPLATE/ticket.md` with the label `ready-for-agent`. Its "done means" checks are ones you can run: a journey, a `coachctl` command and what it prints, a database row, a screen at desktop and phone size. "It looks right" is not a check. Send the owner the link and carry on.

On the build-and-merge track, record the approval now. Never add this label without the owner's words.

```bash
gh issue edit <n> --add-label merge-approved
gh issue comment <n> --body 'Merge approved by the owner: "<their exact words>" (<where, the date>).'
```

## 3. Show me first

Skip this on the build-and-merge track.

1. Build what there is to see. Where several directions make sense, build two or three on one branch behind a temporary switch.
2. Show it: a preview link (the `sandbox` skill), and before and after pictures (the `verify` skill, section 4).
3. Put the owner's feedback on the issue, change its checks to match, and build the next version. Repeat until they are happy.
4. When the owner says to merge, record it as in section 2. Take out the other options and the switch. Without those words, the PR waits.

## 4. Build and prove

1. Build on a branch, with tests.
2. Prove every "done means" check with the `verify` skill. Where a check can be a journey or a script, write it.
3. A check you couldn't run stays unticked and is reported as "not proven".

## 5. Review only what a run can show

Agents reading a diff find nitpicks and features nobody needs. On a risky change, try once to break it in the running app or with a test. Keep a finding, yours or the `code-review` skill's, only when a run shows it.

## 6. Put a correction where it stops the next mistake

When the owner corrects you, fix the case. Then change the code so the mistake can't be written, or add a lint or a test. Write prose only when neither fits. List it under "Review notes" in the PR.

## 7. Open the PR

1. Open it as a draft with the template filled in: `Closes #<n>`, the checks, how it was made, the evidence. `node scripts/pr-description.ts < body.md` prints what is missing.
2. Wait for CI in the background, never with `gh pr checks --watch`, which also waits for optional checks:

   ```bash
   npm run -s wait:ci -- <pr>   # 0 passed, 1 failed or a conflict, 3 timed out or another push
   ```

3. Mark it ready when CI is green and the evidence is complete.

## 8. Merge, only what the owner approved

```bash
node scripts/pr-description.ts --may-merge <pr>
```

It checks the approval on every issue the PR closes, CI, the real-Coach check for a Coach change, the description and the protected paths. It reads the labels live, so run it right before you merge.

- **Exit 0:** merge exactly that commit, check that it landed, and comment with the rules it met and the owner's words.

  ```bash
  gh pr merge <pr> --squash --match-head-commit <sha>
  gh pr view <pr> --json state --jq .state   # MERGED
  ```

- **Exit 1:** don't merge. Fix the record or CI, and tell the owner about anything else. Never add `merge-approved` to get past it, and never turn on GitHub's auto-merge.

When the issue and the PR disagree, the issue's latest checks win.
