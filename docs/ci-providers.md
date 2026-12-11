# Local Verification Guide (No Hosted CI or Live AI Required)

OpenChessCoach PR verification no longer depends on hosted CI machines (GitHub Actions) or live cloud inference providers (Claude, Codex, or OpenCode cloud subscriptions).

The hosted AI workflows (`.github/workflows/verdict.yml` and `.github/workflows/ci-provider-health.yml`) have been removed. All required verification runs deterministically on your own machine with zero cloud subscriptions.

---

## 1. Run full verification locally

```bash
npm run verify:local
```

`scripts/verify-local.ts` runs every deterministic check in one command with no live AI and no hosted CI:

1. `typecheck` — strict TypeScript and Svelte check (`npm run typecheck`)
2. `lint` — ESLint and glossary lint (`npm run lint`)
3. `paths` — verifies `.github/CODEOWNERS` matches `.github/protected-paths.txt`
4. `lessons` — rebuilds `data/lessons/` from `data/lesson-sources/` and fails on uncommitted drift
5. `build` — builds web and backend (`npm run build`)
6. `test` — runs all unit, golden, data, protocol, and ADR tests (`npm test`)
7. `coach-protocol` — runs `node scripts/real-coach-check.ts --fake` to exercise every Coach job through the full protocol using the fake Coach (zero live AI)
8. `journeys` — runs Playwright Player journeys with the fake Coach (`npm run test:journeys`)
9. `verify-app` — launches a disposable verify-mode instance (`npm run verify`), runs `coachctl doctor`, and cleans up the instance

### Optional local PR checks (replace hosted `pr-labels.yml`)

```bash
# Check changed files against protected-paths and coach-paths, validate PR description, and save evidence:
npm run verify:local -- --changed-since origin/main --pr-body /path/to/pr-body.md --out evidence/local

# Also run the deep Lesson Engine check on changed moves (uses network for Lichess tablebase):
npm run verify:local -- --changed-since origin/main --deep-lessons
```

Other flags:
- `--only <step1,step2,...>` — run a subset of steps (unselected steps are omitted, never marked passed).
- `--skip-journeys` — skip Playwright journeys during fast iteration (recorded as `skipped`, never `passed`).
- `--json` — print the structured JSON report to stdout (use `npm run -s verify:local -- --json` or `node scripts/verify-local.ts --json` so npm does not print a banner before the JSON).

---

## 2. Optional local real-Coach and independent Verdict checks

If you have a local model (for example, Ollama via OpenCode or Pi) or a local CLI login and want to run the optional real-Coach structural check on a Coach PR:

```bash
node scripts/real-coach-check.ts --provider auto
# Add --post only when you want to post the "real Coach" commit status on GitHub:
node scripts/real-coach-check.ts --provider auto --post
```

If branch protection or `scripts/pr-description.ts --may-merge` (ADR 0014) still requires a `Verdict` commit status, a **separate agent** (never the agent that wrote the PR) can verify the PR locally and post the status and evidence comment:

```bash
node scripts/verdict.ts --post <out-dir> --pr <PR_NUMBER> --sha <HEAD_SHA> --local --judge-agent "<agent-name>"
```

### What happens to future merges while ADR 0014 still requires `Verdict`

Merge authority (`scripts/pr-description.ts --may-merge`, ADR 0014) is intentionally unchanged by retiring `.github/workflows/verdict.yml`:

- **Docs, tests, or process-only PRs** (`.github/no-verdict-paths.txt`): if `pr-labels.yml` runs on GitHub, it still posts `"Changes only docs, tests or process files: no Verdict needed"`, which satisfies `--may-merge`'s Verdict check.
- **App-changing PRs**: no hosted AI Verdict runs automatically. Consequently, `scripts/pr-description.ts --may-merge` exits `1` (`There is no passing Verdict on this commit`) and **blocks agent auto-merge** unless:
  1. An independent agent (never the PR author) verifies locally and posts a `PASS` Verdict via `node scripts/verdict.ts --post ... --local`, **or**
  2. The owner reviews the local evidence and merges by hand (ADR 0006), **or**
  3. In a separate, owner-approved change, ADR 0014 / `scripts/pr-description.ts --may-merge` (and GitHub branch protection) are updated to remove the `Verdict` requirement.

---

## 3. Owner decisions in GitHub Settings (optional, never changed automatically)

Because repository PRs cannot and should not modify GitHub repository settings, the following cleanup is left to the owner in **GitHub → Settings**:

1. **Branch protection (`Settings → Branches` or `Rules → Rulesets` for `main`):**
   - Remove **`Verdict`** from required status checks (hosted `verdict.yml` has been removed).
   - Confirm **`real Coach`** is not required.
   - Optionally remove **`Checks`**, **`Player journeys`**, and **`Label for review`** from required status checks if you want zero reliance on GitHub Actions runners (`.github/workflows/ci.yml` and `.github/workflows/pr-labels.yml` remain deterministic and use no live AI if you choose to keep them).
2. **Saved AI provider secrets (`Settings → Secrets and variables → Actions → Secrets`):**
   - Delete any unused cloud AI secrets (`CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `CODEX_AUTH_JSON`, `OPENCODE_API_KEY`, `OPENCODE_ZEN_API_KEY`).
3. **Open health-check issue:**
   - Close issue `#112` (`[CI Provider Health] One or more saved AI logins stopped working`), as `.github/workflows/ci-provider-health.yml` has been removed.
