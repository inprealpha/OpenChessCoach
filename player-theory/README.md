# Does a player keep using the old board?

A correct move can hide a bad prediction. This offline research agent tests a specific possibility. A player may know how pins work yet keep counting a defender as free after creating a pin, or as pinned after releasing one. The operational finding is a pattern of answers on fresh boards. The explanation remains open to revision.

**The main engineering result is a reason to withhold advice.** A small set of competing explanations improved forecasts for scripted players who followed those rules. It could do worse than an unchanged prior when a player's rule varied by context. On a separate benchmark of actual historical moves, individual history offered little extra predictive value after population calibration. No human used this prototype in the study.

## Try it locally

Use Python 3.12 in this directory. After installing one dependency, the commands below run offline.

```sh
python -m pip install -r requirements.txt
python -m unittest -v
python reproduce.py --trace
python reproduce.py --check
python coach.py --game twin.pgn --side white --count 8
```

`--trace` runs a deterministic simulated player. `--check` recomputes the metrics in [results.json](results.json) from the supplied public fixtures and cached policy forecasts. The last command reviews an opening and asks fresh questions in the terminal. Uppercase pieces are White. Answer whether a specified reply is **legal**, irrespective of its value. Answers stay in memory unless a dedicated local file is supplied.

## A move that proves very little

Play **1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Nd7**. Change White's fifth move while keeping Black's reply and the candidate knight move fixed.

| Position | Candidate | Is …exd6 legal? | Stockfish after the candidate | Maia probability of Nd6 |
| --- | --- | --- | --- | ---: |
| 5.Qe2 Ngf6 | 6.Nd6# | No. Leaving e4 exposes Qe2 to Ke8 through the e7 pawn. | Mate in one | 69.488% |
| 5.Bd3 Ngf6 | 6.Nd6+ | Yes. The queen is on d1. | −3.86 for White | 0.00496% |

A person who always tries a knight check could find the first mate by accident. Someone who works out the recapture could make the same move. The prototype gives the move alone zero weight in its reasoning model. A private PGN can suggest an example for discussion. The historical move and a retrospective recollection stay separate from scored answers.

## The test that changes the story

In the scripted run the player begins with a broad self-assessment of missing pins. Two historical positions let us challenge that interpretation.

1. **A pin appears.** In [the first example at ply 46](cases.json), Black plays 23…gxf6. Can the white knight on g4 take f6? The g7 pawn has just vacated the g-file. The black queen on g8 now pins the knight to the king on g1. The scripted player says yes. The legal answer is no.
2. **A pin disappears.** In the next example at ply 79, White plays 40.Qxf4. Can the g5 pawn take f4? The pinning queen has just left g3. The black king on g6 is safe after …gxf4. The scripted player says no. The legal answer is yes.

Ignoring all pins predicts two yes answers. Carrying forward the old board predicts the observed opposite errors. In an eight-question demonstration, the player made both newly pinned errors and all four released-pin errors, while answering both unchanged controls correctly. The agent then required a separate eight-question challenge before allowing this wording.

> On eight fresh positions where the move changed a pin, your answer matched the starting board every time. You got both unchanged examples right. You may be carrying the earlier pin forward. We can test whether seeing the resulting board helps.

That advice is deliberately scoped. The agent has yet to establish why a specific move happened, whether this generalizes to a live game, or whether the display will help.

## What the experiments found

**Actual historical moves.** One immediate recapture decision per game, six historical players, 1,453 earlier games and 971 later games. Lower Brier score is better. The target was whether the player recaptured, regardless of engine preference.

| Forecast | Held-out Brier |
| --- | ---: |
| Aggregate frequency | 0.20691 |
| Personal frequency with shrinkage | 0.20621 |
| Maia-3 at a common 1800 input | 0.07110 |
| Maia calibrated on other players | 0.06817 |
| Calibration plus personal offset | 0.06807 |
| Calibration plus nearby personal examples | 0.06906 |

The personal offset changed Brier by −0.000095 against calibration alone. A descriptive paired 95% game bootstrap spanned −0.000657 to +0.000458. These six players and this decision type give little basis for claiming an individual lift.

**Synthetic reasoning probes.** Six scripted policies, 48 noisy runs each, eight questions per run, then forecasts for 96 separate positions. Every estimator sees the same actively selected answers except the row marked random. The target is a player's yes or no answer to a legality question.

| Forecast | Held-out Brier |
| --- | ---: |
| Assume 80% correctness | 0.21099 |
| Unchanged mixture of explanations | 0.19412 |
| Four nearest examples by chess features | 0.15198 |
| Separate accuracy for each motif | 0.14629 |
| Rival explanations after random questions | 0.15057 |
| Rival explanations after active questions | 0.12440 |

On two additional scripts that changed rules by color or defender type, the active model scored **0.21772** after 12 questions. Feature retrieval scored 0.19861 and the untouched mixture 0.19146. A follow-up model allowed separate rules in a few contexts. It helped on the switches it could represent and barely beat the prior on other switches. This is an exploratory stress test with simulated answers.

**The cost of checking a finding.** In a separate synthetic audit with 192 persistent old-board scripts and 192 context-switching scripts, a direct finding after 20 active questions identified 85 persistent cases and generalized too broadly in 7 conditional cases. A 12-question screen followed by eight independent checks identified 98 and generalized too broadly in zero. Eight simpler fresh checks without balancing color and defender type were comparable at 101 and zero. The results support trying an independent check. They leave open the best way to choose those checks. Around half the intended cases still went unreported.

## What to retain

Store the question reference, study day, response, and evidence type. Derive the current explanation by replay. A single selected self-assessment can weakly influence which question comes next. Eligibility for feedback ignores that assessment. Assisted answers, skips and game choices cannot increase the unaided score.

The comparison of two displays uses 16 fresh questions. The later unaided check uses eight more, seven to thirteen days afterward. These are experimental options. A product could spread the questions over visits, ask only when the distinction would affect coaching, and stop when the player declines. A better assisted score says little about lasting change.

```sh
python coach.py --file participant.json --count 12
python coach.py --file participant.json --count 0 --verify
python coach.py --file participant.json --count 0 --display
python coach.py --file participant.json --count 0 --retest
python coach.py --file participant.json --log
python coach.py --file participant.json --forget CASE_ID
python coach.py --file participant.json --clear
```

Verification and display run only when the preceding evidence supports them. `--retest` needs a completed comparison and the stated delay. Use a different dedicated file per person. The optional local answer file is sensitive plaintext. Each save uses an owner-only temporary file and atomic replacement on POSIX. Old records expire on reopening at 120 days. Forgetting removes the chosen records and recomputes derived results. Copies, backups, shell history and terminal output are outside this prototype's control. A production service would need authenticated isolation, encryption, deletion across derivatives and explicit sharing controls.

Read [Methods and limitations](METHODS.md) for the experimental design, exact data sources, deployment boundaries and optional engine rebuild.

