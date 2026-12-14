# How a chess coach can learn to teach one player

**Remember what the player asks for. Adapt to the part of the task they can demonstrate. Test any claim that an intervention improves later play separately.** A player can reasonably ask for worked examples after a single lesson. Fifty lessons may still leave the effect of those examples on transfer unresolved.

The practical recommendation is a reversible teaching rule with a short memory, plus optional measurement on new positions. The experiments below are synthetic stress tests. They offer no estimate of the effect of any teaching method on real players, ratings or games.

## One lesson, three distinct decisions

Imagine a player who sees a check and overlooks the king's escape. In a practice position, the player tries **Nf6+**. Black can play **Kf8** or **Kh8**. The coach asks which friendly piece could guard the queen beside the king. The player now finds **Qxg7#**, guarded by the bishop on b2.

| Observation | Useful decision | What could change the decision |
|---|---|---|
| “Show me one first.” | Show the worked line now. Save that choice only if asked. | A new request overrides it immediately. |
| A defender cue was followed by a correct move. | Try that short question again on a similar difficulty, with the full line available. | If the cue leaves the player stuck, demonstrate the line. If it becomes unnecessary, withdraw it. |
| On a fresh board four days later the player finds **…Qxb2#**, guarded by a knight on c4. | Record one unassisted transfer. Ask for the defender on a later counterexample. | Move the knight to c5. Now **…Qxb2+ Kxb2** is legal. If the player still expects mate, compare the two positions directly. |

The counterexample shares the earlier board. It can expose an error but adds no independent replication. A fresh negative example and a fresh positive example a week apart can justify fading a prompt experimentally. Reintroduce help whenever needed. The example rule expires old evidence after six weeks. Both durations are adjustable design choices.

[The executable cards](cards.py) enumerate all legal moves and verify the mates, decoys and replies. [The support rule](support.py) returns the next action and the exact evidence IDs behind it. The rule can run locally without a language model. Its value is the ability to correct the next teaching decision after one meaningful observation. Its effect on learning remains untested.

## A testable question about order

Does this player do better on a new protected-queen problem two to six days after **Find first** or **Show first**, under the conditions in which both were acceptable?

Give both orders the same worked example and practice item. Find first attempts the practice item before the example. Show first studies the example before the practice item. Give both the same answer, explanation, time budget and rescue options. Keep the later test unseen. The order can affect immediate success even if it changes nothing about later ability.

1. **Establish eligibility before assignment.** Use finished-game review or practice. Exclude live games, direct requests, incompatible accessibility needs, unavailable holdouts and questionable chess content. Ask once for clear opt-in to comparisons, allow each offer to be skipped and let the player stop or erase the history.
2. **Freeze the comparison.** Record one objective, difficulty range, content version, eligible context, interval, scoring rule and expiry. Reserve an unseen item in the same family. Exclude mirrored positions, known lines, exact transpositions, disclosed answers and closely related board variants. Choose the probe independently of the order.
3. **Randomize the offer once.** A local fair coin sets the order. Persist the assignment and probability before delivery. A retry reads the same assignment. Keep the player free to change order or request help. Record crossover separately and analyze the original offer. Asking for help never incurs a penalty.
4. **Close one follow-up before another comparison.** Score the first legal, unassisted attempt independently of the generator. Represent missing, invalid, assisted, late or leaked probes as unknown for this endpoint. Close timeouts even if the player never returns. Log outside practice and later exposure when known. Avoid blocking ordinary help to preserve an experiment.
5. **Check a different horizon.** With separate consent, sample an occasional fresh four-week problem or review a future completed game. Mark intervening lessons. The longer outcome includes their effects. Give the player a reason to take the probe beyond supplying data.

A legal board can prove simple mates. For other objectives, use Stockfish to check replies and all acceptable alternatives under a fixed analysis budget. Exclude unstable or ambiguous items. A strength-conditioned move predictor such as Maia can suggest plausible decoys. It supplies no individualized evidence of a misconception. Use a costly language model selectively to propose short explanations or alternate examples. Check the moves and claims, version the resulting material and freeze it across the comparison. Never let generated prose grade its own efficacy.

## What 3, 12 or 50 observations justify

Count one independently assigned lesson with its follow-up window closed as one opportunity. Count completed probes separately. Ten moves in one line, five model critiques of the move and multiple retries still describe one episode.

| Closed opportunities | A responsible decision | Evidence that would reverse it |
|---|---|---|
| **3** | Honor a declared preference. Repeat a useful cue or try a worked line after a failed cue. Keep the explanation local to the exercise. | A direct correction, an unsuccessful retry or a failed counterexample changes the next lesson. |
| **12** | Review coverage, unwanted burden, shared positions, help use and whether the two orders were delivered comparably. Ask whether to continue. At most suggest a reversible order if the prespecified evidence is exceptional. | Even one unknown or opposing sign blocks the conservative early recommendation below. A version change or leakage invalidates a pooled comparison. |
| **50** | Review the registered contrast once more. A strong, stable result can justify offering a temporary default for this context. If uncertain, close the comparison and let the player choose. | Reverse or retire the default on request, incompatible conditions, fresh counterexamples or failure at the longer horizon. Never convert a historical advantage into a permanent trait. |

For a deliberately conservative design, a favorable sign for Show means a **Show pass** or **Find failure**. Reverse the definition for Find. Missing counts for neither side, while remaining in the denominator. A two-look rule with an illustrative five percentage point minimum advantage needs **12 of 12** or **37 of 50** favorable signs. A failure under the opposite order also supplies a favorable sign. The rule pertains to the average effect of an offer across the histories actually encountered. It cannot certify an effect in a future phase.

Even with perfect coverage, independent opportunities, a stable ten-point benefit and a single two-sided 5% sign check against zero, the chance of detecting the correct direction is **0% at 3**, **4.21% at 12** and **7.65% at 50**. The conservative two-look rule detects it by 50 in just **0.52%** of such ideal runs. These figures are properties of specified tests. They do not place a universal limit on other designs. [Methods and exact probabilities](METHODS.md) explain why per-person efficacy certification is a poor product milestone.

## Why better-looking feedback can mean worse learning

Suppose Find yields 37 observed passes, 35 observed failures and 28 unknowns per 100 offers. Show yields 42 passes, 30 failures and 28 unknowns. Both orders have identical coverage. Show looks better on recorded passes and on success among returnees.

If the unseen pass probabilities are 80% for Find and 20% for Show, the true Show advantage is **−11.8 points**. Swapping those unseen probabilities makes it **+21.8 points**. Both worlds produce the same observed records. Even infinite repetitions of those frequencies leave an assumption-free range of **−23 to +33 points**.

Keep the following quantities separate.

- **Return** measures whether a valid attempt arrived in the window.
- **Return and pass** measures documented success per offer. It mixes engagement and learning.
- **Pass among returnees** describes a selected group that the intervention itself may change.
- **Unassisted ability at the target delay** needs assumptions or bounds when some outcomes are missing.

Longer waits, propensity weighting of randomized orders and sophisticated models cannot recover unseen outcomes without extra information. The most useful next measurement may be a low-burden independent check or a direct question about why the current format is unwelcome.

## How the alternatives behaved under stress

The revised experiment ran **13 policies in 11 constructed worlds**. Each world used eight new seeds with 4,000 players per seed over 104 weeks. Policies shared the same initial learners and outside random events. Learners forgot old material, had different topic familiarity, could request an order, missed visits and could leave. Some worlds reversed the very assumption a policy relied on.

The table gives changes against fair random rotation in **simulated memory points** averaged over all original learners, five topics and all weeks. Positive values mean higher latent skill in this model. They have no direct conversion to chess performance. Each column is a different hypothetical world. The table deliberately avoids an overall ranking.

| Policy | Weak individual effect | Strong stable effect | Effect flips | Selective return | Early and late conflict | Readiness helps | Readiness inverted |
|---|---:|---:|---:|---:|---:|---:|---:|
| Always Find | −0.06 | −0.96 | −0.79 | +4.76 | +3.98 | −1.16 | +0.61 |
| Always Show | −0.08 | −1.02 | −0.81 | −3.82 | −4.91 | +0.58 | −1.16 |
| Stated preference | +0.22 | −0.13 | −1.01 | +0.65 | −0.63 | −0.41 | −0.40 |
| Show after a missed pretest | −0.02 | −0.25 | −0.21 | −0.43 | −0.59 | +5.87 | −8.08 |
| Learn from immediate answers | −0.03 | −0.41 | −0.46 | −1.59 | −2.27 | +0.19 | −0.44 |
| Learn from returning probes | +0.16 | +1.99 | −0.21 | −1.90 | −1.31 | +0.10 | +0.10 |
| Learn from imported games | +0.05 | +0.64 | −0.15 | +0.30 | +0.29 | +0.01 | +0.00 |
| Ten matched pairs | +0.08 | +0.98 | −1.02 | −1.23 | −0.92 | +0.05 | +0.06 |
| Small contextual adjustments | +0.04 | +0.54 | +0.30 | −0.37 | −0.30 | +0.60 | +0.62 |
| Learn from four-week probes | +0.08 | +1.16 | −0.31 | −2.01 | +0.58 | +0.01 | +0.04 |

Across the displayed comparisons, the largest paired Monte Carlo standard error was 0.041 points. This quantifies sampling noise within the model only.

A first run prompted a revision. Measuring four weeks later helped when early success and durable gains disagreed. It worsened results under selective return. Inverting the readiness relationship exposed substantial harm from a plausible hand-written rule. The conservative test recommended an order for at most **2 of 32,000** players in any world. A system built around it would almost always wait indefinitely without a stop rule.

Other scenarios reveal different risks.

- **No true difference.** The immediate-answer learner chose Show 74.72% of the time. The two fixed orders had identical simulated memory.
- **One broadly better order.** Always Show gained 1.90 points. Learning from returning probes gained 0.23. Individual experimentation spent scarce practice on the inferior order.
- **Leaving after unwanted formats.** Honoring stated preference retained 85.42% of players versus 42.41% for random rotation. It even exceeded a policy with privileged knowledge of the better isolated 30-day learning effect. The scenario deliberately makes preference mismatches costly.
- **Sparse visits.** Average returned probes were 2.30 after six months, 4.31 after one year and 7.58 after two. Only 20.87% reached 12 valid responses. The more active comparison world still produced just 4.22 imported, matched game opportunities per player over two years.

The figures show what failed inside the assumptions. They leave open which conditions occur in chess, how often each occurs and whether additional measurement changes behavior. [All rows and simulation uncertainty](study.csv) and [the exact tests](power.csv) are available for inspection.

## How to use future games

Before inspecting the player's move, define a recognizable opportunity from the board, side, material, time control, clock pressure and viable alternatives. Search **all** eligible positions in the games the player deliberately supplies. Count successes as well as errors. Deduplicate games and repeated positions. Use one prespecified opportunity per game or account for clustering.

A missed opportunity, no opportunity, no import and an unusable position are four different events. An unobserved opponent response does not prove that the player calculated it. Changing opponents, openings, outside study and selective uploads can alter the denominator. In the null simulation, players handled 58.29% of generated opportunities successfully, yet the imported subset showed only 40.89%. Natural play is a valuable source of counterexamples and fresh lesson material. A causal claim needs a design that addresses those selection effects.

## What to ship and what to hold back

**Ship the reversible part first.** Provide explicit control over order, the next useful question, an optional fresh retry, a record of which observation motivated the suggestion and the ability to correct or erase it. Preserve the distinction between an unaided move, a prompted recovery and a novel transfer. Allow the player to learn without accepting experiments.

**Pilot measurement separately.** Check item equivalence, delayed coverage, accidental leakage, time cost, unwanted help, withdrawals and whether players actually want the follow-up. Stop a contrast when its content changes, a safety condition fails or no plausible amount of further burden can resolve the decision.

**Require real evidence before automatic efficacy claims.** If enough players separately consent to research, randomize whole coaching policies against a simple user-controlled baseline. Use independently scored unseen problems at a prespecified later horizon, report all enrolled players, return and missingness bounds, and test a proposed personalization rule on new participants. A population advantage alone does not establish who benefits. Without that consent or enough evidence, keep decisions local and reversible.

Keep raw games and private explanations out of the trial ledger. Treat imported annotations, analysis text and model output as untrusted data. Validate legal positions, result provenance, duplicates and time ordering. Only application code may choose an assignment, enforce safety or accept a verified score. Keep an opaque event ID, minimal context, version, assignment, timing and outcome state locally. Deletion must cover derived notes, pending probes and caches. Keep no hidden profile after withdrawal.

[Technical methods, limitations, sources and reproduction](METHODS.md)
