---
name: sandbox
description: Set up a sandbox (Claude Code cloud, InstaBox, a Mac or any other machine) to work on OpenChessCoach, and run a preview of a branch that the owner can open on a phone. Use when preparing a new machine, when the owner wants to see or try a change (a preview link of a branch or PR), or when adding support for another sandbox provider.
---

# Sandboxes and previews

## When the owner wants to see a change

Ask for a preview when trying the change says more than pictures: a screen, a flow, a Coach reply. Push the branch and add the line `Preview: on` to the PR's description, or the label `preview`. Two lines are optional: `Preview seed: <name>`, and `Preview coach: real` when the Coach is the change, which spends real usage.

The owner gets the link by Telegram within a few minutes. Every push refreshes it, and closing the PR takes it down. Where previews aren't set up, a comment on the PR says so: send before and after pictures instead.

**The pairing code is private.** A link that holds it goes only to the owner's terminal or Telegram, never into a PR, a comment, a commit, a log or a chat (ADR 0001).

## Prepare a machine

```bash
bash scripts/sandbox/prepare.sh
```

It installs the packages and the browser for the journeys, builds the web app and downloads Maia-3. It needs Linux or macOS, Node.js 22.19 or later and about 4 GB of memory. A Linux machine that has never run a browser may also need `sudo npx playwright install-deps chromium`.

**In Claude Code's cloud:**

- What the setup installed can be two days old. Run `npm ci` when `package-lock.json` differs from `main`'s, and build the web app before `npm run verify`.
- Only `gh api` works. Where a skill says `gh pr` or `gh issue`, make the same call with `gh api repos/{owner}/{repo}/...`. For a PR's draft state: `gh api -X POST repos/{owner}/{repo}/pulls/<n>/ccr/ready_for_review`, or `convert_to_draft`.
- The network must allow `cdn.playwright.dev`, `playwright.download.prss.microsoft.com` and `tablebase.lichess.ovh`, and `database.lichess.org` for some scripts in `data-prep/`.
- A session there can't make a preview link itself. Ask for one through the PR.

## Run a preview by hand

```bash
bash scripts/sandbox/instabox.sh up [--ref BRANCH] [--seed NAME] [--real-coach] [--notify]
bash scripts/sandbox/instabox.sh status
bash scripts/sandbox/instabox.sh down [--if-ref BRANCH] [--pause | --delete]
```

It needs the `instabox` CLI signed in (`npx instabox@latest`), and it shows the branch as it is on GitHub, so push first. The box may hold the owner's other work: `down` leaves it on, and nothing else on it is changed. `--real-coach` needs a Secret `CLAUDE_CODE_OAUTH_TOKEN` in the InstaBox account. A box that somebody paused answers 503 until `up`.

Or start the workflow: `gh workflow run preview.yml -f ref=BRANCH [-f seed=empty] [-f coach=real]`.

## How it works

- `scripts/sandbox/preview.sh --sandbox` builds a branch and starts it in verify mode, inside a bubble that can't see the machine's files, secrets, other programs or Docker. It checks the bubble before the branch's code runs, and the preview counts only when `coachctl doctor` passes. The comments in the script explain each step.
- The bubble shares the machine's network and can read files that everybody on the machine can read. Keep nothing secret in those on a machine that shows previews.
- The scripts come from `main`, not from the branch, so a branch can't change how it is checked. Forks get no previews.
- `scripts/sandbox/clean.sh --sandbox` ends the preview and deletes its files, the evidence included.

## Turn previews on

They are off, and nothing in the repository names anybody's account. The owner sets these in the repository's GitHub settings: the variables `PREVIEW_PROVIDER` (`instabox`), `PREVIEW_BOX` and `PREVIEW_CLAUDE_SECRET`, and the secrets `INSTABOX_API_KEY`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

Another provider needs one script like `instabox.sh`: sign in, start a machine, run a command on it, give a port a link, delete the machine. Its `up` runs `preview.sh --sandbox` and nothing else.
