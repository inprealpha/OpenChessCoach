# AI reviews are advice, on request

> Amended in December 2026: the Verdict is gone. In eight weeks it judged 102 commits. About four of its nine `FAIL`s were defects, and four were about the PR's description. Nobody has asked for one since 22 December, while about twenty PRs merged. Every PR now runs the main Player journeys in Safari's engine and Firefox too, which is where its phone findings would show. Keeping it meant about 3,500 lines, three AI providers' logins in the repository's secrets, and a weekly check of those logins that failed three times in five. To bring it back, revert the commit that removed it; the secrets it used were left in place. What this ADR says about the Verdict below is history. The rest applies.

A PR merges on checks that need no AI subscription: Checks and Player journeys, plus the labelling job. The Verdict (ADR 0013) and the real-Coach check (ADR 0006) stay, but they run only when someone asks, and `main` requires neither. One person maintains this project. A required check that runs on that person's own Claude, Codex or OpenCode login stops every merge when a login expires, a limit is reached or a provider is down, and none of those say anything about the change. On PR #177 every automated check passed, and the PR was held up by a review that failed it for a missing description and a missing real-Coach result.

This partly supersedes ADR 0006, ADR 0013 and ADR 0014:

- **The Verdict starts from a `/verdict` comment** by someone with write access, or by hand from the Actions tab. Marking a PR ready starts nothing. A request can be made on a draft and on any kind of change.
- **No AI status appears unless someone asked for it.** The labelling workflow posts none, so nothing sits pending with no job behind it.
- **A result says what kind it is.** `FAIL` is a defect the judge reproduced. `UNPROVEN` is new: no defect seen, but a point that matters couldn't be checked. An incomplete description or a real-Coach check that didn't run is a note, never a `FAIL`. A run that couldn't judge posts an error with its reason. Neither an error nor a skipped run is ever a pass.
- **The real-Coach check is worth running before a release** when a PR has the `touches-coach` label. It never blocks a merge.
- **An agent may merge without a Verdict** when the owner approved it and the other rules of ADR 0014 hold. What a review found still counts: anything but a plain `PASS`, a judge still running, or a failed real-Coach check goes to the owner. So does a Coach change without a passing real-Coach check, because CI only ever sees the fake Coach.

## Considered options

- **Keep the Verdict required, with more fallbacks.** ADR 0013 already had three providers, a local fallback and a workflow to publish a local result. Each was added so that a required check could be satisfied when the one before it was unavailable.
- **Delete the Verdict.** It finds things tests don't, because it uses the app. That is worth asking for on a risky change. (Chosen after all, see the amendment.)

## Consequences

- The evidence rule of ADR 0006 stands: a PR shows its change working in the running app. The labels still say when that evidence is missing.
- Fewer PRs get a second look by a judge that didn't write them. The owner asks for one when a change is risky, and protected paths still wait for the owner.
- The native installer checks on Windows, macOS and Linux still stop a release from being published (`release.yml`). They need no AI either.
- `main`'s branch protection lives in GitHub's settings, not in this repository: `Verdict` has to be removed from its required checks by hand in the repository's settings.
