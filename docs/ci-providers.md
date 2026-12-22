# CI AI Providers & Fallback Guide (Plain-English Owner's Guide)

OpenChessCoach has two AI checks for pull requests. **Both are optional and run only when you ask** (ADR 0015): no pull request waits for an AI subscription.

- **Verdict** — an independent AI judge that boots the app, clicks through the changes, and decides `PASS`, `PASS+NOTES`, `UNPROVEN` (no defect seen, but something couldn't be checked) or `FAIL` (a defect it reproduced). To ask for one, comment `/verdict` on the pull request, or use **Actions → Verdict → Run workflow**.
- **real Coach** — an automated check that runs every Coach job (Lesson, Hint, Why Question, Review, Think deeper) and verifies the Coach never invents illegal moves or breaks its rules. It runs as part of a Verdict you ask for, or on any machine with `node scripts/real-coach-check.ts --provider auto --post`. Worth doing before a release that changes the Coach.

When you ask for one, CI tries your configured providers in priority order, checks your saved logins once a week, and supports running the exact same checks on an independent agent's machine if every CI provider is down.

---

## 1. How the fallback order works

By default, CI tries providers in this order:

1. **Codex** (`codex`) — first choice.
2. **Claude** (`claude`) — used automatically whenever you renew Claude and save a key or token.
3. **OpenCode free ZDR models** (`opencode`) — last-resort zero-cost fallback that runs automatically in GitHub Actions with no paid key. To ensure no sensitive information is kept by a free provider, unauthenticated free OpenCode is **strictly pinned to Zero-Data-Retention (ZDR) free models**:
   - `opencode/deepseek-v4.1-flash-free`
   - `opencode/hy4-flash-free`
   - `opencode/longcat-2.5-free`

   Non-ZDR free models (such as `opencode/big-pickle`) are never used. If none of the ZDR free models is available, CI moves on instead of falling back to a model that retains data. When free OpenCode runs **Verdict**, both the GitHub status check and the PR comment are clearly labeled **`[weaker judge: opencode]`** so you know it was judged by a weaker free model.

**Smart fallback rule:** CI only falls back to the next provider when a secret is missing or a provider rejects the login / hits a billing or rate limit (`401`, `403`, `429`). If a provider runs and finds a real bug (`FAIL` or a Coach structural failure), CI **stops immediately and reports it** — it never retries a real bug on another model. The report doesn't block merging.

---

## 2. Click-by-click setup in GitHub (what you need to do)

### Step A (Optional): Save a subscription login in GitHub Secrets

You do **not** need to create a paid or free API key. With no secrets saved, GitHub Actions automatically tries OpenCode's free ZDR models above whenever the runner's IP still has daily free quota. Whenever you have an active subscription (such as Claude) and want GitHub Actions to use it first, add its secret in **GitHub Secrets** (encrypted passwords stored in your repository so GitHub Actions can use them without ever showing them publicly):

1. Open your repository on GitHub: `https://github.com/inprealpha/OpenChessCoach`
2. Click **Settings** (top menu bar).
3. In the left sidebar, click **Secrets and variables → Actions**.
4. Make sure you are on the **Secrets** tab, then click **New repository secret**.
5. Add one of these secrets (you can add more than one — CI will follow your priority order):

| Secret name | Provider | Notes |
| --- | --- | --- |
| `CLAUDE_CODE_OAUTH_TOKEN` | **Claude** | Claude subscription OAuth token (add back whenever you renew Claude). |
| `OPENAI_API_KEY` | **Codex** | Optional pay-as-you-go OpenAI API key (set a small monthly spend cap at [platform.openai.com/settings/organization/limits](https://platform.openai.com/settings/organization/limits)). |
| `ANTHROPIC_API_KEY` | **Claude** | Optional pay-as-you-go Anthropic API key. |
| `CODEX_AUTH_JSON` | **Codex** (not recommended on public repos) | See section 3 below before using this. |

> **If you pause a subscription later:** You don't need to edit any code. Either delete the old secret in **Secrets**, or leave it alone (CI will skip it after an auth error, and the weekly health check will remind you to clean it up).

### Step B (Optional): Change the provider order without touching code

**GitHub Variables** are plain-text settings you can edit in GitHub's web UI.

1. Go to **Settings → Secrets and variables → Actions → Variables** tab.
2. Click **New repository variable**.
3. Name: `CI_PROVIDER_ORDER`
4. Value: a comma-separated list, e.g. `codex,claude,opencode` (or `claude,codex,opencode` whenever you renew Claude).

Optional advanced variables (you do not need to set these unless you want different providers for the two checks):
- `JUDGE_PROVIDER` — overrides the order for **Verdict** only.
- `COACH_CHECK_PROVIDER` — overrides the order for **real Coach** only (supports `codex,claude,pi,opencode`).
- `OPENCODE_ZDR_FREE_MODELS` — comma-separated list of Zero-Data-Retention free OpenCode models (defaults to `opencode/deepseek-v4.1-flash-free,opencode/hy4-flash-free,opencode/longcat-2.5-free`; set to `none` to disable free OpenCode fallback).
- `CODEX_JUDGE_MODEL`, `CLAUDE_JUDGE_MODEL`, `OPENCODE_JUDGE_MODEL` — override the model name for a specific judge (for unauthenticated free OpenCode, `OPENCODE_JUDGE_MODEL` must be in the ZDR allowlist).

### Step C: Update `main` Branch Protection (exact clicks)

GitHub's **Branch protection** (or **Rulesets**) controls which checks must be green before GitHub lets a pull request merge into `main`:

- **Required: `Checks`, `Player journeys` and `Label for review`.** None of them uses AI.
- **Not required: `Verdict` and `real Coach`.** They appear only when someone asks for them, so requiring one would block every merge until someone does.

**Exact steps in GitHub:**

1. Open your repository on GitHub: `https://github.com/inprealpha/OpenChessCoach`
2. Click **Settings** (top menu bar).
3. In the left sidebar, click **Branches** (under **Code and automation**).
   - *(If your rule is under Rulesets instead of Branches, click **Rules → Rulesets** in the left sidebar and click the ruleset for `main`.)*
4. Next to `main`, click **Edit**.
5. Scroll to **Require status checks to pass before merging**.
6. If **`Verdict`** or **`real Coach`** is in the list of required status checks, click the **`×`** next to it.
7. Scroll to the bottom of the page and click **Save changes**.

Or, in a terminal where `gh` is signed in as you:

```bash
gh api -X DELETE repos/inprealpha/OpenChessCoach/branches/main/protection/required_status_checks/contexts -f 'contexts[]=Verdict'
```

> **How CI protects your API keys on a public repo:** `verdict.yml` always runs as it is on `main`, so a PR cannot modify its own judge workflow, and the gate **rejects all fork PRs** before any secret is ever loaded (only branches pushed by collaborators with write access to `inprealpha/OpenChessCoach` can run). Provider secrets are scoped strictly to the judge/Coach steps — never job-level and never exposed during `npm ci` or build steps — and every configured secret is scrubbed before public artifacts are uploaded. Still, because the judge runs PR code pushed by repo collaborators, set a low monthly spend cap on `OPENAI_API_KEY` (e.g. $10–$15) as recommended by OpenAI's non-interactive Codex docs.

---

## 3. Can a ChatGPT / Codex subscription login work inside GitHub Actions?

**Short answer: technically yes for a few days, but OpenAI officially advises against it on public repos — use `OPENAI_API_KEY` instead.**

Here is what OpenAI's official Codex CI/CD documentation says:

1. Codex stores your ChatGPT subscription login in `~/.codex/auth.json` and automatically refreshes the token bundle about every **8 days** (or on `401`), writing the refreshed tokens back to disk.
2. Because GitHub Actions runners are fresh virtual machines wiped after every job, a static `CODEX_AUTH_JSON` secret does **not** get updated on disk and will stop working once the token rotates unless you refresh it manually.
3. OpenAI explicitly states: *"The right way to authenticate automation is with an API key... Do not use this workflow (`auth.json`) for public or open-source repositories."* Because `inprealpha/OpenChessCoach` is a public repository, `OPENAI_API_KEY` with a low monthly spending limit is the safe, set-and-forget choice.

`scripts/ci-providers.ts` still supports `CODEX_AUTH_JSON` (raw JSON or base64) and automatically scrubs its tokens from public artifacts, in case you ever test it temporarily.

---

## 4. Weekly login health check

Every Monday at 09:17 UTC (and anytime you click **Run workflow** in **Actions → CI Provider Health**), GitHub runs a tiny probe against every secret you have saved:

- If a saved login stops working (expired subscription, revoked key, or empty credit balance), the workflow automatically **opens (or updates) a GitHub issue** titled `[CI Provider Health] One or more saved AI logins stopped working` with plain-English fix steps.
- Once you update or delete the broken secret and re-run **CI Provider Health**, the workflow **closes the issue automatically**.

---

## 5. Independent agent local fallback (when no CI provider works)

If all CI providers are unavailable (for example, every paid login expired and free OpenCode is rate-limited), a Verdict you asked for ends in a clear `Verdict` error listing the failed providers. You can merge without one.

If you still want a Verdict, a **separate agent** — never the agent that wrote the PR — checks out the PR's exact head commit and runs the same checks locally:

```bash
# 1. Verify the PR's head commit and run the real-Coach check (if touches-coach):
node scripts/real-coach-check.ts --provider auto --post

# 2. Run the Verdict judge against the PR (writing verdict.json + verdict.md into <out-dir>),
#    then post the Verdict status and PR comment:
node scripts/verdict.ts --post <out-dir> --pr <PR_NUMBER> --sha <HEAD_SHA> --local --judge-agent "<agent-name>"
```

The posted PR comment clearly records:
- which commit SHA was tested,
- that it ran as a local independent fallback and which agent ran it,
- the full `verdict.md` evidence (what was checked, commands, and results).

### Publish a local Verdict when the judge has read-only status access

If the automated Verdict ended in an error (including a run limit) and the independent judge
cannot write commit statuses, the repository owner can publish the result from GitHub Actions.
The owner checks that the judge did not write the PR and that the evidence supports the result.
The workflow checks the comment format and commit. It cannot establish independence by itself.

1. Have the judge post the local report as a PR conversation comment from an owner, member or
   collaborator account. Use the local format from `scripts/verdict.ts`, or this template.
   Replace the placeholders with the actual SHA, result and observations.

   ```markdown
   <!-- verdict sha=FULL_40_CHARACTER_SHA -->

   ## Independent local Verdict · PASS+NOTES

   Name the judge and describe what they checked.

   ### Evidence

   Include the commands, results and any limitations.
   ```

2. Review the report and copy its comment link. In **Actions → Publish local Verdict → Run
   workflow**, select **main**, paste the comment link and full tested SHA, and confirm the
   exact result (`PASS` or `PASS+NOTES`). Start a fresh dispatch for each attempt.
3. Check the PR's **Verdict** link. It should open the evidence on that PR. Only an open,
   non-draft PR from this repository targeting main with the same head SHA is eligible.

The publisher only handles a Verdict in the `error` state. A failure needs investigation.
A new commit needs fresh evidence. CI, real Coach, owner review and merging remain separate.
