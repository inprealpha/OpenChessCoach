# Research by question

[Ten positions to try](exhibits/README.md) · [Where the samples overlap](PROVENANCE.md) · [Replay instructions](REPLAY.md) · [What the release omits](BOUNDARIES.md)

The archive uses decisions from completed public games, composed positions, scripted responses and software tests. No study here assigned lessons to human players and measured their later performance. A move forecast, an engine grade and an unaided answer on a new board each answer a different question.

## Which position deserves another look?

| Study | What changed | Why the comparison matters |
|---|---|---|
| [Shortlists and four forecasts](selection/README.md) · [methods](selection/METHODS.md) | In 256 games, forecasts found 153 recorded errors versus 93 without them. A separate engine gave 130 versus 84. | A change of judge moved both counts. A recorded error only establishes an opportunity to review. |
| [January 2013](selection/january/README.md) · [fixed plan](selection/january/frozen/PROTOCOL.md) | Weighting unlisted moves by 484/889 found 472 errors versus 435 in 768 games, with 3,012 versus 2,826 forecasts. | The cheaper variant retained the zero shortcut and found 471 at the lower call count. |
| [Eight clocked windows](selection/clocked/README.md) · [protocol](selection/clocked/frozen/PROTOCOL.md) · [paired cells](selection/clocked/cells.csv) | Half credit where a listed error existed found 745 versus 681 errors in 1,280 games, at 4,836 forecasts each. The paired 95% interval was +45 to +84 errors. | Different cohorts and weights separate this test from January. The 30-second analysis counts contributions to the full denominator. |
| [Whose history?](matching/README.md) · [timing](selection/offer/README.md) | Estimating a personal weight changed five of 124 choices. Both methods found 34 severe errors. | Compare against a fixed half weight and reassigned histories. A saved Review and a new Review can also expose different offers. |

## When does a prior move help?

Archive dates below identify the games used. A later archive can include returning accounts. The experiments use different eligibility rules, units and forecast targets.

| Evidence | Read the result alongside its strongest control |
|---|---|
| [Changing one opening reply](opening-thesis/README.md) · [compact deck](opening-thesis/cards.md) · [larger search](opening-thesis/findings.md) | The compact rule selected 436 of 1,760 same-colour histories. In the next ten games of that colour, 132 reached the changed board and 28 used the familiar move there. The larger catalogue contains 337 combinations of a changed position and a move. |
| [One extra question in February 2013](testbed/README.md) · [methods](testbed/METHODS.md) | In 1,182 of 3,080 eligible cases, the next distinct opponent reply matched the proposed one. In this subset from 606 accounts, selectively using 708 recorded answers matched 562 later moves (47.55%). Random selection at the same budget would average 46.55%. Using every recorded answer reached 47.80%. |
| [Fourth moves in 2014](longitudinal/README.md) · [exploration](longitudinal/SIMPLE-CHECK.md) · [validation plan](longitudinal/VALIDATION-PLAN.md) · [replay](longitudinal/REPLAY.md) | For each White account we counted its first April visit to each full position record, including the halfmove clock. Across 87,963 visits, the count rule reduced log loss by 0.1835 bits per move. Only 25,192 visits had a March answer from that account. On those returns the rule matched 67.65% and copying the most frequent answer matched 67.05%. The published extract covers count forecasts and follow-ups. Some planned model and engine comparisons are outside it. |
| [Rejected opening warning](real-fork-audit/README.md) | A witnessed capture looked dangerous, yet the repeated move was sound on both boards in 103 of 154 selections. The proposed warning passed 26 times. A single Queen’s Gambit offer accounted for 73 selections. [Three search budgets](real-fork-audit/README.md#does-a-deeper-search-change-the-warning) agreed on 21 strict warnings. |
| [A broader memory study](memory-lab/README.md) · [2015 Maia results](memory-lab/maia.md) · [controls](memory-lab/evidence.md) | Personalizing Maia surfaced nine more flagged moves in 3,600 slots. Restoring annotated games changed the sample. Personalization then added 216 correct guesses on 26,332 decisions new to those histories, yet the selector found 16 fewer flagged moves in 3,600 slots. Both intervals for flagged moves include zero. Better move prediction did not reliably improve exercise choice. |
| [Attacked pieces](practical-player/README.md) · [definitions](practical-player/methods.md) | The decision is whether to move the attacked piece or play elsewhere. A deeper search retained 250 of 306 initial large-loss flags. |
| [Later opportunities](retention/README.md) · [delayed test](delayed/CHAPTER.md) · [reassignment](limits/README.md) | Of 100 accounts, seven had no severe miss and twelve had no qualifying follow-up after their first miss. Of the remaining 81, 72 avoided a severe miss on the next qualifying board. Selecting accounts by early misses can reverse the apparent trend. In a separate comparison the five-game personal topic found misses for 21 of 32 accounts versus 23 for the common topic. |

## What could the position teach?

| Try | Test or counterexample |
|---|---|
| [Which capture did they play?](recorded-reply/README.md) | Look at the position behind the question. Two rules produced exactly 261 prompts each in a stress test, but the moves and even the correct answers differed. |
| [An expected reply](human-agency/README.md) · [keep the player's idea](coach-studio/README.md) | Play through a rook capture and the stronger reply it overlooks. Then try a nearby game where the original idea still works. |
| [Can the king take?](legal-lesson-lab/README.md) · [Must the king take?](personal-protocol/README.md) · [Good and still lost](agent-trial/README.md) | Separate legal captures, forced replies and the best remaining move. A six-lesson library covered 35 of 58 screened cases. Adding newly generated comparisons covered 41. |
| [Which recapture permits mate?](transfer-bank/README.md) · [Which check mates?](opportunity/README.md) | Include positions with both answers or neither. An elementary shortcut solved ten of twelve curated mate questions. |
| [A change of plan](replies/README.md) · [a defender moves](doublecapture/README.md) · [a knight's purpose](intent/README.md) | Verify the same move on both boards. In the intent study an ordinary six-move shortlist recovered three more cases than the plan-aware alternative. |
| [Invent the opponent's move](mentor/README.md) · [audit two directions](countertest/Results.md) · [test for shortcuts](transfer/README.md) | A rules-only solver passed 65 of 144 exercises without seeing the plan. The search-assisted comparison reached 80 versus 122. A [stricter repair rule](transfer/revisions.md) yielded 60, 76 and 117 on the same submissions. The 312, 255 and 222 assignment sets belong to overlapping screens. |
| [An opponent sets up a return match](lesson-ecology/README.md) · [play locally](lesson-ecology/return-match.html) · [experiments](lesson-ecology/return-match-lab/README.md) | Winning endgames permit exact checks. Similar chances were rare on the selected opening boards. The practice game uses constructed positions. |

## Can a question survive a change of game?

- [Goal recall](goal-recall/README.md) checks what a chess assistant can retrieve in 450 calls with invented Goals. Compare the missed bishop check and the irrelevant match on an opening name.
- [Returns in games](real-returns/README.md) counts how often a legal question recurs for a public account. Compare the first opportunity, the [fewest legal replies](real-returns/EXPLORATORY.md) and [requiring a king move](real-returns/KING.md).
- [Practice cadence](cadence/README.md) checks when a hint ever gets a fair later test. More evenings and more boards per evening have different effects.

## How much can the coach infer?

| Evidence | Control or failure |
|---|---|
| [First question](one-choice/README.md) · [independent challenge](one-choice/one-judge/FINDINGS.md) · [routing worksheet](personal-protocol/blind/worksheet.md) | The two leading selectors agreed on 49 of 50 decisions. Two model runs used the same 18 authored questions. A direct menu remains an alternative. |
| [An impossible calculation](mind-reader/README.md) · [rival explanations](player-theory/README.md) · [a longer simulation](inquiry/appendix.md) | A plausible explanation can fail when a scripted player switches rules. Six historical players provide a separate forecast check. |
| [A fixed cue sequence](observe-only/README.md) · [a scheduling failure](trace-skeptic/README.md) | Under equal success probabilities, four completed checks produce an apparent 50-point winner in ten of sixteen answer patterns. |
| [Randomized offers](fair-tutor/README.md) · [teaching order](teaching-policy/README.md) · [power table](teaching-policy/power.csv) | Vary skipped attempts, carryover and the delay to the next test. These are synthetic sensitivity checks. |
| [Coach comparisons](coach/README.md) · [costs](coach/COSTS.md) · [short captions](caption/README.md) | In the fourth comparison, model judges rated 13 of 16 answers on each build as resolved. A compact caption rule developed after inspecting the sample supplied a concrete difference on 332 of 1,442 test moments. |
| [Learning literature](references/README.md) · [model references](references/models.md) · [source list](references/sources.tsv) | The cited work motivates fresh, delayed tests. It does not establish a teaching effect in this app. |

## Software checkpoints

[The upgrade check](upgrade/README.md) tests two paired browsers, two saved Reviews, a desktop restart and a later practice session without the desktop. The replay accepts the CI package or rebuilds the same commits.

[Release choices](CHOICES.md) explain which PRs overlap and what the combined branch adds. [Design revisions](versions/README.md) preserve dated checkpoints. Links to [Study Table](https://github.com/inprealpha/OpenChessCoach/tree/bd51703a2ab81406844de20a698209de212171db), [Decision Book](https://github.com/inprealpha/OpenChessCoach/tree/a601abe7940de0ae6a778600de1b74101e0ec114), [Scoresheet](https://github.com/inprealpha/OpenChessCoach/tree/a392d15fd3412aa7cefc30e64a83b285a627da2a) and the [selector](https://github.com/inprealpha/OpenChessCoach/tree/a61b1792f0290c197f643afa5501ac3bcd6854f7) supply reference checkouts. Historical observations came from working copies during development. The links can include subsequent changes. Some early notes call Scoresheet “Paper” and Decision Book “Turn.”

For the archived transfer, prepared-answer and grader checks, use [0b778b9](https://github.com/inprealpha/OpenChessCoach/tree/0b778b94f70e54a3d6cbbcb7e50c6ee4aa983bce). This ancestor of Decision Book reproduces the recorded outputs. The [paired replay](transfer/revisions.md) shows what changes by the later checkpoint.

- [Blind visual assessment](blind-team/README.md), [interaction observations](qa/folio.md) and [fixed-input replay](qa/replay.md) concern particular builds. The images used for the assessment are absent.
- [Grader regression cases](book-exam/README.md) and [caption hazards](review-exam/README.md) describe concrete misleading explanations.
- [Cost of choosing a check](king-cost/README.md) times five implementations across 22,000 calls in Node and Chromium.
- [Which check should come back?](king-return/README.md) compares three rules on two more archive months with a separate audit of unclaimed draws.
- [Was a king move necessary?](escape-audit/README.md) tests a shortcut based on remembering the game and two ways of choosing a check.
- [A legal answer can lose a queen](legal-cost/README.md) compares legal order, copying the game, piece values, Maia, shallow search and reuse of Review. It includes a blind worksheet, a separate test of replay order and [reproduction instructions](legal-cost/REPLAY.md).
- [How fresh is a fresh board?](practice-pairs/README.md) tests a shortcut and a deliberately repeated position across Review and Learn.
- [How long does Black take to answer?](response-time/README.md) measures 64 replies in two browsers. A saved reply and a short search can look equally fast. Six interrupted searches show where the difference matters.
- [Prepared answers](instant-answer/README.md), [worker cost](worker-cost/README.md) and [startup failures](worker-cost/browser-startup.md) measure local software behavior. Browser timings depend on the tested environment.
- [Independent chess checks](field-checks/README.md) and [the exhibit replay](exhibits/methods.md) explain what can be verified without the original searches.
