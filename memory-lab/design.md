# What should survive the next game?

A fact about a position, a prediction about a move, a report about a thought and an agreement about coaching each need a different source of authority. A coach can preserve all four without turning them into a permanent description of the player.

## One position, two lessons

Open [the four-line study](case.pgn) in a PGN reader. The anonymous starting position and first four plies come from the [Lichess CC0 puzzle export](https://database.lichess.org/#puzzles). The remaining branches are analysis. Both learner comments below are fictional.

White plays **37.Nd2**. After **37…Ne2+**, the knight checks the king and attacks the queen on c3. White has exactly three replies, Kf1, Kg2 and Kh1. Black can take the queen after each one. The pawn can then take the knight.

| What the learner says | What the coach could ask next |
|---|---|
| “I didn’t see the check.” | “Before you move the knight, what checks could Black give next?” |
| “I saw it. I thought bxc3 fixed it.” | “After bxc3, which white piece and which black piece are gone?” |
| No explanation yet | “What were you expecting after Nd2?” |

A legal contrast is **37.Qd3 Ne2+ 38.Qxe2**. The queen moved off the fork square and now covers e2. This line tests one threat. Black can choose another reply. [The verifier](bench/verify_case.py) checks the original puzzle, every continuation and the complete set of legal king moves.

If a player corrects their explanation, the next question changes. The original moves and any evaluation of them stay intact. If they later withdraw the game, the example, attached explanation, evidence counts and contributions to forecasts must all disappear from the active profile.

## A small local implementation

Use one encrypted, access-controlled vault per player on the desktop. Start with indexed source tables. Compute a fresh lesson summary on demand. Stockfish analysis and model predictions are expensive enough to cache separately using their full input and version. A compact policy computation over indexed rows took tens of microseconds in the warm in-memory test. At that scale, an additional persistent summary introduces another place to correct and delete data for little gain.

| Record | Authority and minimum content | How a change propagates |
|---|---|---|
| Game or exercise attempt | Verified importer records starting position, variant, full played prefix, player color, clock evidence, completion and assistance | Keep exact position reconstruction separate from approximate retrieval. Reject conflicting duplicates. |
| Evaluation | Analyst stores engine build, budget, mover perspective, candidate, continuation and uncertainty | A new evaluation supersedes its own prior result. It can invalidate a proposed lesson. |
| Opportunity | A versioned rule records why the decision qualified, whether a safe choice existed, and outcome including successes | Re-run a changed rule on both successes and misses. Preserve unresolved cases separately. |
| Explanation | The player can approve, correct or withdraw a report attached to one decision | Never let an inferred motive outrank the player’s own qualification. Preserve disagreement without choosing a psychological diagnosis. |
| Agreement | Explicit scope, coaching preferences, exclusions and expiry | A pause or revocation invalidates pending answers and future recommendations. |
| Forecast | Legal probabilities, history provenance and model version | A withdrawal removes observed counts and expected probabilities for every legal alternative. Recompute on version change. |

A position key used for comparison can omit information essential to grading. The executable tests pair identical piece placements with different castling rights, en passant status and draw counters. They also establish that two **identical complete FEN strings** differ in threefold-claim eligibility when only one has its played history. Store the game prefix. Treat approximate matches as suggestions for inspection.

## What the language model receives

A trusted host authenticates the player, checks the device and purpose, and decides whether review is available. In the prototype, active play, a locked vault, a stale grant or an expired request stop retrieval. A real host needs a dependable completion signal. An external board the host cannot observe remains outside that guarantee.

The host builds a bounded brief with the cue, clock family, observation window, qualified opportunities, misses, clean later tests, local source references, and an optional player-approved statement. Keep free-form notes out of this path. When the player asks about a past conversation, a separate scoped search can return a quoted source for inspection. A nearby sentence may fail to answer the question. The model cannot turn its own prior prose into new evidence, choose another profile, run arbitrary database queries or approve a claim about the player.

In one test policy, two misses among three independent days opened a practice question. A new unprompted success called for a transfer check. A second clean day including a game spaced the lesson out. A later miss reopened it. These cutoffs test state transitions. They have no established instructional validity. The product should compare retention on later unfamiliar positions while tracking hints, mistakes and successful defenses.

For example, in [the fictional replay](results/replay-results.json) an earlier report about a fork belongs to day 19. A new miss on day 43 carries no report. The brief contains the six eligible dates, three misses and the local references. The coach can say, “You handled this in practice and in a later game. What were you expecting this time?” It has no basis to repeat the day 19 explanation as the cause of the new miss.

Now an analyst corrects the day 43 topic to tempo. The fork query immediately shows two clean dates since the last miss, including a game. Withdrawing that game leaves one independent practice result and changes the suggested next step to a transfer check. Withdrawing the day 19 source also removes the learner’s statement. Each step changes the next question without asking a model to rewrite its own earlier narrative.

## Updates and erasure

1. Compare the current vault revision with the one the writer used. Validate authority and commit a change, dependent invalidations and the new revision atomically. Reject conflicting stale writes. Idempotent imports leave the revision alone.
2. Recheck access immediately before display. Cancel pending jobs and drop generated drafts or cached answers when their revision changes. Rechecking cannot withdraw text the user has already seen.
3. On deletion, remove the source and descendants, rebuild affected indexes and forecasts from retained roots, and prevent old synchronizations from silently reimporting withdrawn rows. A minimal keyed suppression marker remains personal data. Explain its purpose and lifetime. A full vault wipe must handle its key too.
4. Stop long-lived readers. Handle full-text indexes, write-ahead logs, temporary files, embeddings, backups and any remote processors explicitly. Require a restore procedure that honors withdrawals newer than the backup. SQL deletion alone cannot establish physical erasure from storage media.
5. Pair the phone with a revocable, narrowly scoped session. The example serves only a topic chosen by the requester and fetches no private history for that route. Private review can be an online-only option. A device that already has offline plaintext cannot be made to forget on demand.

[The SQLite prototype](bench/vault.py) implements revision checks, a separate report table, scoped views and invalidation. [The forecast ledger](bench/residual_ledger.py) adds versioned exposure records. Both operate on synthetic inputs. Authentication, encryption, phone transport, backup recovery and production concurrency are design requirements beyond these tests.

### What if the desktop opens the wrong file?

A grant that names the active player can still point at the wrong file. In a [separate host test](bench/binding.py), a caller supplied the second player’s label when reopening the first player’s unbound database. The original storage class returned the first player’s practice day.

Bind each vault installation to a random identifier and an independent secret kept by the trusted host. Check the file’s binding and expected revision before loading history. Issue grants for that installation so an old answer cannot return when the same player starts over and a revision number happens to match. If the data and trusted record disagree, stop review until recovery reconciles them. Keep a restore path that can replay revocations or explicitly start a clean installation.

The [host adapter](results/binding-results.json) rejected a misrouted file, wrong key, cross-player answer, retired installation, stale backup and unresolved commit. The backup still contained plaintext. This demonstration uses a volatile registry and a serialized writer. Its keyed marker detects routing errors. It cannot authenticate all database contents, survive loss of the trusted registry or defend against a compromised host. Production requires protected persistent keys, authenticated storage and crash recovery.

## Products this supports

* **Replay without a profile.** Let the player review one completed decision and decline retention of derived claims.
* **A casebook of contrasts.** Retrieve a miss alongside an independently successful defense. Let the player explain the difference. If no verified pair exists, label a composed alternative explicitly.
* **A rehearsal opponent.** Before seeing the saved answer, predict a plausible player move and compare it with the engine’s assessment. Show uncertainty and permit correction of the intended plan.
* **A lesson that can end.** Retest a claim on later unfamiliar opportunities. Let the evidence move the lesson into maintenance or remove it entirely.
* **A searchable private notebook.** Offer opt-in recall of previously approved notes with source text. Keep preferences editable even if the original conversation was forgotten.

Decide which of these to ship by testing the task it serves. Predictive accuracy is one measure for a rehearsal opponent. A durable lesson needs evidence of improved play after the hint is gone.
