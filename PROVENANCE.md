# Which evidence comes from which games?

Several studies use a [public Lichess CSV mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212). It contains 20,058 historical rows gathered through the Lichess API. It is a convenience sample. A study account represents one username. The data cannot establish how many distinct people played the games. The studies describe recorded play, generated exercises and software behavior. None assigned lessons to these players or measured a teaching effect.

## Overlap

| Sample | Selection | Where it appears |
|---|---|---|
| Repeat players | 48 focal accounts with 12 games each. The first 16 accounts supply development data and 32 supply evaluation data. There are 576 game IDs. | [Selection](selection/METHODS.md#sampling), [captions](caption/README.md), [matching](matching/README.md), [delayed transfer](delayed/CHAPTER.md), the [reply control sample](replies/METHOD.md#other-samples) and the [mentor](mentor/README.md) and [countertest](countertest/Results.md) studies |
| Additional games | 256 games with 512 distinct usernames, disjoint from the repeat sample. Each of four rating bands supplies 64 focal sides. | [Selection](selection/README.md), [intent](intent/METHODS.md#source-and-scope), [transfer](transfer/README.md) and the [primary reply comparison](replies/METHOD.md) |
| Longer histories | 224 accounts with 20 games each, or 4,480 player-game observations and 4,473 distinct game IDs. A deterministic 100-account subset supplies the last two checks. | [Retention](retention/methods.md) |
| Mating opportunities | First 400 distinct move strings with both players rated 1000–1799. This separate filter permits overlaps with the other samples. | [Which check still mates?](opportunity/README.md) |

The repeat-player study split focal accounts between development and evaluation. Two opponents appeared on both sides of that split. Seven exact positions appeared in both caption sets, accounting for 14 evaluation records. The matching experiment uses the same 32 evaluation accounts as the repeat-player study. The transfer experiment reuses the 256 additional games. Of these, 144 yielded cards. Thirteen cards share their entire move prefix with a knight-placement question in the intent study. Only one of these 13 followed the costly branch in the source game. Across **all** 144 cards, the costly branch was played 13 times.

[Practical Player](practical-player/README.md) uses another filter on the same mirror. Its 212 histories contain 4,170 games. The [recapture bank](transfer-bank/README.md) draws 12 of its 72 positions from the same CSV and the other 60 from January 2013 rated Lichess games.

The longer histories include 306 distinct move strings also present in the repeat sample and 40 in the additional sample. The 100-account subset includes 141 and 18 respectively. A move string is the recorded sequence of moves. Different games can share a sequence. Treat the chapters as related analyses. Adding their denominators would double-count observations.

The [rejected tactical warning](real-fork-audit/README.md) uses the same public CSV, with its own opening, identity and deduplication filters. It follows 3,963 accounts with at least two games and counts one qualifying pair for each of 154 accounts. Many share the same opening.

## Other archives and exercises

- The [recorded capture test](recorded-reply/README.md) uses the first 400 standard games starting from the usual position in the January 2013 Lichess archive. Its deliberate preference for boards with conflicting answers makes it a regression test. The games can overlap other January studies. Counts from the two search depths refer to the same positions.

- The [January selection study](selection/january/README.md), [smaller memory studies](memory-lab/reproduce.md), [Coach Studio](coach-studio/MEASUREMENTS.md) and [four legal questions](personal-protocol/README.md) all draw on the January 2013 Lichess archive. Their samples can overlap. Coach Studio also uses January 2025. The four questions exclude positions matching the 72-position bank, the application puzzles, lessons and reference games under the [stated placement filter](personal-protocol/REPRODUCE.md).
- The [legal lesson lab](legal-lesson-lab/REPRODUCE.md) and [opening forecast study](testbed/REPLAY.md) both use January and February 2013. Their decision filters differ. The [opening rehearsal study](opening-thesis/replication.md) uses January, March and May 2013.
- The [clock study](selection/clocked/README.md) uses eight short windows from 2022 through 2025. The [deployed Maia memory experiments](memory-lab/maia.md) use 2015 archives. [Player Theory](player-theory/README.md) and [Mind Reader](mind-reader/README.md) use historical games from PGN Mentor. Each study describes its own filters and additional sources.
- The [legality study](agent-trial/README.md) reuses the 959 public application puzzles and eight graded game fixtures. The [rook lesson](human-agency/README.md) uses a composed position. The [cue comparison](observe-only/README.md) and [randomized tutor](fair-tutor/README.md) use synthetic outcomes. The [routing worksheet](personal-protocol/blind/worksheet.md) contains authored questions. Both model runs used those same 18 items.

The [coach comparisons](coach/METHODS.md#study-design) use authored questions, puzzle positions, fixtures and generated answers. The [grading checks](book-exam/README.md), [interface replay](qa/replay.md), [browser observations](qa/folio.md) and [worker timings](worker-cost/README.md) use selected cases and controlled inputs. A passing regression test establishes the behavior of a particular build under the stated conditions.

## What the shared files disclose

**A public position can still be linked to the game.** Do not treat a study label as a guarantee of anonymity. The release has no account names for the online players, direct game links, exact game timestamps or raw game archives. Numeric study ordinals preserve clustering in selected analyses. Even short move sequences can identify a game in an archive. The [legal-question source check](personal-protocol/REPRODUCE.md#selection) found that 15 of 16 illustrated move sequences, including the two following moves, occurred just once in the source. Some examples contain a public opening sequence, puzzle identifier, or a few moves around a decision. Complete games from the online cohorts, historical collection row keys and the long trajectories used by the transfer and intent studies stay outside this release. The [review probe](review-exam/README.md) includes eight tactical or historical demonstration lines, some played through checkmate.

The original source check matched all 2,174 caption records and 312 tactical assignments by position and played move. It also matched the preceding moves of 205 intent examples and 379 knight placements. Caption and tactical study ordinals start at zero. An assignment’s ply names the proposed move, one ply after its setup.

The [72 recapture examples](transfer-bank/README.md) begin one capture before the decision. The original history check matched 12 examples to the CSV and 60 to the January 2013 rated archive. The [legal lesson lab](legal-lesson-lab/README.md) now uses a constructed fixture that reaches the same decisive tactic. Coach Studio retains [959 public puzzle positions](coach-studio/puzzles.json) without the game corpus. The worksheet answers, teaching dialogue and artificial responses are research examples.

Keep downloaded games, local account mappings, complete grades, restored cases and application sessions outside the release. Use the [history reconstruction guide](REPLAY.md#history-dependent-replays) in a separate working directory.

## The 2014 follow-up

The [fourth-move study](longitudinal/README.md) selected 378 full FEN records using January and February 2013. They represent 343 distinct boards when matching only piece placement, side to move, castling rights and legal en passant. The halfmove clock distinguishes the remaining records. Each White account contributed its first visit to each full FEN in the test archive. The January-to-February 2014 analysis was exploratory. The March-to-April 2014 comparison used a [locally fixed validation plan](longitudinal/VALIDATION-PLAN.md). Neither the same account across months nor a second analysis of the same source is a new independent participant. Its [observation rules](longitudinal/REPLAY.md) differ from the 2013 and 2015 analyses. Those percentages belong to separate questions.

## Reproduction levels

Run [the denominator check](check_denominators.py) with `python3 -B check_denominators.py` from the release root. It uses only the standard library. It checks shared positions, counts and selected comparisons in the distributed records, including the paired intervals for the clock study. Rebuilding the original samples, searches and account-level uncertainty requires additional inputs.

- **Check the supplemental studies.** The [local runner](field-checks/README.md) replays move trees, recomputes worksheet scores, exercises policies and checks aggregate arithmetic. It can also regenerate the ten simulated worlds.
- **Check a table.** The [selection ledger](selection/evidence.json), [mentor ledger](mentor/observations.json), [retention outcomes](retention/outcomes.json.gz), [delayed cache](delayed/evidence.json.gz) and [worker traces](worker-cost/timings.json.gz) allow checks of the results given the recorded inputs.
- **Check chess claims.** The [reply examples](replies/examples.py), [tactical proof](countertest/study/proof.py), [mate exercise](opportunity/audit.py) and [intent replay after local input reconstruction](intent/METHODS.md) test legal moves and finite continuations. A stored engine score remains a finite search estimate.
- **Rebuild from public games.** The [selection rebuild](selection/rebuild/README.md), [retention procedure](retention/methods.md) and [mate sweep](opportunity/README.md#reproduce) document external inputs. Rechecking every engine search or model output is a separate task. Earlier model sessions and historical browser loads cannot be recreated exactly.

## Sources and software

The [Mitchell J dataset](https://www.kaggle.com/datasets/datasnaek/chess) credits Lichess contributors and is marked CC0. The SHA-256 of the source CSV with original line endings is `e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129`. The [Lichess database](https://database.lichess.org/) documents the source game and puzzle releases. The mirror’s selection is credited separately above. Use the [software and model notices](https://github.com/inprealpha/OpenChessCoach/blob/992c0481cd344c590e56a1692b4985f7225dc946/THIRD_PARTY_NOTICES.md) and chapter-specific instructions to identify the tested tools.

The [2014 count study](longitudinal/REPLAY.md), [opening forecast replay](testbed/REPLAY.md) and its excerpt in the [exhibits](exhibits/methods.md) are distributed under [AGPL-3.0-or-later](testbed/COPYING). The adapted OpenChessCoach caption baseline is distributed with its [GPL license](caption/LICENSE) under GPL-3.0-or-later. The project source is [OpenChessCoach](https://github.com/inprealpha/OpenChessCoach). The chapters rely on external installations of [Stockfish](https://stockfishchess.org/), [python-chess](https://github.com/niklasf/python-chess), [chessops](https://github.com/niklasf/chessops) or the University of Toronto Computational Social Science Lab’s [Maia-3](https://github.com/CSSLab/maia3), as specified in each chapter. The package contains no engine binaries, neural network weights or tablebase files.

## Three tests of the return path

[Goal recall](goal-recall/README.md) uses 90 synthetic cases and five rules. Repeated calls reuse the same cases. The revised rules were designed after seeing the probes. [Returns in games](real-returns/README.md) selects accounts from the same January 2013 archive that supplied other studies in this collection. All three selectors in that chapter reuse the same accounts. The 1,227 accounts with five more games are a subset of 2,048 sampled accounts. A subsequent date is a calendar observation. It does not establish 48 hours of elapsed time.

[Practice cadence](cadence/README.md) simulates visits to the same 72 positions studied in [the hint analysis](trace-skeptic/README.md). The game opportunities, model calls and simulated visits describe three different populations. None includes observed learning by people using this app.

The [echo audit](escape-audit/README.md) deliberately reuses the two September cohorts in [the earlier comparison](king-return/README.md). It revisits the reply actually played and the handling of unclaimed draws. Those observations do not add independent players to the earlier samples.

The [legal example study](legal-cost/README.md) reuses January 2013, adds another block of January accounts and excludes the January selection pool from the December 2013 learner draw. The archive is public. The same player can appear as an opponent and the same position can repeat. The cases tested are first eligible returns in game histories, without any observation of lesson requests. The [worksheet](legal-cost/cards.md) is a selected subset of disagreements in January. Model votes, engine searches and browser trials are distinct kinds of evidence about some of the same positions. No result in this study is a measurement of player learning.
