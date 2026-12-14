# Which reply deserves the next minute?

**“What did you expect them to play?”** Accept a move or “I had no reply in mind.” On a finished game, compare the actual reply, the strongest reply the engine found and a plausible reply from similar games or a move model. Collapse duplicates. Let the player handle one surprise before revealing an evaluation. Then show the first concrete consequence and try the original plan against another reply.

This is a proposal. The [reply audit](../replies/README.md) found that even where two lines suggested *different* continuations, the original continuation still passed in **110 of 182** pairs. Give a playable alternative credit. A move predictor can suggest a challenge. A player’s reason has to come from the player.

## What published accuracy means

Move agreement is the fraction of positions where the model’s first choice matches the recorded move. Read comparisons within each study. Different clocks, players and filters change the test.

| Study | What the authors measured |
|---|---|
| [McIlroy-Young et al., KDD 2020][maia], ``4–5, Tables 1–2 | Nine Maia models targeted Lichess bands 1100–1900. Maia 1100 peaked at **50.8%** agreement on the 1200 band, Maia 1900 at **52.9%** on 1900. The [authors][oldcode] recommend one search node and warn the models play stronger than their labels. Measure playing strength separately. |
| [Tang et al., NeurIPS 2024][maia2], `4, Tables 1, 2 and 4, Figs. 8 and 10 | Maia-2 uses both ratings. Its rapid test averaged **53.25%** across groups. On a separate engine-annotated sample the mean perplexity was **4.07** versus **4.67** for Maia 1900. Lower perplexity means better probability assignment to the recorded moves on average. Fig. 8 concerns game outcomes. Move probabilities still need their own calibration test. The probability of the best move rose monotonically with rating on just 27.61%, 28.51% and 26.38% of positions across the three groups. Poorer moves were harder to predict. |
| [Monroe et al., Chessformer, ICLR 2026][maia3], `4, Tables 1 and 8 | On the same **884,049** filtered 2022 Lichess blitz positions, Maia-2 scored **52.0%**. Maia-3 at 5M, 23M and 79M parameters scored **55.4%, 56.6% and 57.1%**. The 5M history comparison gave 54.0% without history and 55.4% with either seven or 31 prior boards. Training games spanned January 2023 to July 2025. The test excluded the first ten moves and positions after either clock first dropped below 30 seconds. Test openings, rapid play, beginners and time pressure separately. |
| [McIlroy-Young et al., KDD 2022][individual], Table 2 | With 1,000 games, individual fine-tuning scored **49.7%** against **52.7%** for the nearest Maia. With 5,000 it scored **55.0%** against **53.2%**. |
| [Tang et al., Maia4All][few], `4.1 and Table 1 | With 800 historical positions per player, roughly 20 games, the prototype scored **53.22%** against **51.46%** for Maia-2, with perplexity **4.2988** against **4.5316**. The 110 held-out blitz players each supplied 2,048 test positions. The [release][fewcode] uses a validation-selected extension, with **53.49%** against **52.20%** at the same history size. The [repository][fewrepo] identifies the work as TMLR 2026. The first figures come from the linked author manuscript. |

Two blunder studies answer a different question. [Anderson, Kleinberg and Mullainathan, KDD 2016][errors], Tables 1–2, used tablebases in endings with at most six pieces. On 600,000 balanced FICS decisions, the fraction of legal moves worsening the theoretical result yielded **73%** classification accuracy. Ratings alone gave **55%**. The [2020 Maia paper][maia], `5.1, trained a separate classifier for a drop of at least ten percentage points in estimated win probability. It scored **67.7%** using the board and **71.7%** with metadata on nine million blunders and nine million non-blunders. Both tests deliberately balanced the labels. Neither estimates how frequently a player will blunder in a game.

## A ranking rule to try

After the proposed move, let `p(r)` be the predicted probability of each legal opponent reply. Swap the player roles and ratings for this forecast. After each reply let `q(r)` be the learner model’s total probability on continuations meeting a fixed standard of play. Skip terminal branches. Rank practice candidates by **`p(r) × [1 − q(r)]`**. A frequent reply with few likely good answers rises to the top. Keep the strongest refutation available independently, however rare. Check a learner’s submitted move against strong defense.

Suppose four legal continuations have probabilities `(.40, .35, .15, .10)`. Only the last two fail. The model places **.25** on failure. A second model assigns `(.40, .05, .35, .20)`. The same first choice with the same confidence now hides **.55** on failure.

If the moves evaluated so far cover .80 of the distribution and .12 is known to fail, total failure probability under the model lies in **[.12, .32]**. The remaining .20 might all pass or all fail. Renormalizing the listed moves gives .15, which answers a question conditional on playing a listed move. These bounds address missing labels only. They say nothing about model error, search error or likely benefit from practice. See the [actual selection comparison](../selection/README.md) and [independent arithmetic check](check.py).

## What changes when people play?

**Realism.** [Eisma, Koerts and de Winter, 2024][turing] report 24 players each playing eight 5+0 games with ten-second opponent moves. Players often judged Maia human and described downgraded Stockfish moves as strange. This comes from the repository abstract. In a separate historical study, [Gaessler and Piezunka, 2023][trained], ``4.1 and 4.4, Tables 1 and 4, estimated about **11 Elo points** higher ratings with earlier regional chess-computer access. The interaction between access and an opponent blunder for winning was **−2.8 percentage points**. Regional diffusion was a proxy for access. The study cannot tell us how much individuals trained or which modern bot to choose.

**Playable continuations.** In [Hamade et al., ICLR 2024][skill], ``3–5, Table 1, a short-lookahead agent paired with Maia 1100 scored **66.5%** of available points against Leela paired with Maia 1100. A fair coin chose each mover. All players were engines.

[Narayanan et al., April 2026 preprint][value], ``4.1 and 5.1–5.3, Fig. 3, tested **20 people across 600 continuations**. Participants started *after* an assigned move and played 3+2 against a behavior model. Researchers selected positions predicting at least 20% improvement over both Stockfish and a behavior policy. Below standardized rating 2000, players did better after moves chosen for human follow-up than after Stockfish or recorded human moves. The highest group showed no detectable advantage over Stockfish. The study tested continuing a move someone else chose. Finding it unaided later remains open.

[Park, July 2026 preprint][equal], `4.1, found a median absolute rating-adjusted score deviation of about **1.8 percentage points** across 1,661 frequently reached opening positions assessed as equal. The primary comparison across disjoint accounts retained 1,630 positions after removing singletons. Players select their openings, limiting any causal recommendation.

**Explanations.** [Choudhury et al., November 2026 preprint][trace], `3.3, Tables 2, 3 and 9, combined Leela search with Maia-3 candidates. Four reviewers rated the same 25 puzzles. Mean aggregate ratings were **4.09** for the position-only baseline and **4.36** out of five for the full recursive approach. Of the latter’s extracted factual claims **90.3%** passed deterministic checks. That percentage concerns individual statements. A model judge rated the isolated Maia comparison. Learner transfer was unmeasured. Our [feedback examples](../transfer/feedback.md) illustrate why even a legal recapture can be misleading advice.

## What would justify adding complexity?

| Question | Comparison to run |
|---|---|
| Which reply is realistic? | Freeze predictions before revealing games. Compare first-choice accuracy, top-three coverage and log loss with smoothed frequencies by rating. Add an engine first-choice baseline. Score the played reply even if absent from the shortlist. |
| Is the difficulty estimate usable? | Fix side, tolerance, engine and node budget or use tablebases. Recheck borderline scores. Compare predicted and observed failure by probability band on untouched first attempts. Report Brier score and uncertainty against ratings plus clock and the fraction of bad legal moves. Withhold percentages if calibration is weak. |
| Is a profile worth keeping? | Compare earlier personal history, the same amount from a similarly rated stranger, and ratings alone on identical future decisions. Exclude repeated openings, pair results by player and drop the profile if swapping histories makes no useful difference. |
| Does a bot help? | Cross bot family with achieved strength. Randomize order, conceal labels and balance color, clock and starts. Measure realism and later success exploiting unfamiliar mistakes separately. |
| Does wording help? | Compare a verified line alone with the same line and checked text. Ask for a reason first. Keep the text only if the benefit justifies the extra errors and time. |
| Did the lesson teach? | Within each player randomly assign comparable concept families to equal-time practice using the actual reply alone, adding the strongest reply, or adding a model-selected reply. After seven days test fresh boards unaided. Include cases where the motif fails. Predefine a worthwhile gain, account for clustering by player and report dropouts. |

Keep related positions from one game together. Separate calibration data from the final chronological test. Record the exact models, weight digests, move history, both ratings and their platform, clocks, first-attempt status and seed locally. Compare prompted exercises separately from unprompted decisions.

## Implementation checks

- [Maia-2 bins][bins] are 100 points wide from 1100 through 1999, with one lower and one upper bin. [Inference][inference] masks illegal moves and rounds to four decimals. Save probabilities before rounding. The second output is White’s expected game score, counting draws as half. Select rapid or blitz weights explicitly.
- [Maia-3 UCI][uci] defaults to temperature 1, top-p 1 and history reconstruction off. For a deterministic first choice use `maia3-5m --use-uci-history --temperature 0` with `position startpos moves …`. Capture the masked probability distribution directly. The displayed win, draw and loss estimates and derived centipawns describe game outcomes.
- The pinned [release notes][m2code] specify MIT for Maia-2 code and released rapid and blitz weights, GPL-3.0 for original Maia and Maia4All, and AGPL-3.0 for Maia-3. Check the exact artifacts before deployment.

[Teaching evidence and a ten-day check](README.md) · [Consulted versions](sources.tsv). All paper results are author-reported. No model was retrained for this review.

[maia]: https://www.cs.toronto.edu/~ashton/pubs/maia-kdd2020.pdf
[oldcode]: https://github.com/CSSLab/maia-chess/blob/749204cf5979ce7f8b0412e804a4ee7c83c49ff8/README.md
[maia2]: https://www.cs.toronto.edu/~ashton/pubs/maia2-neurips2024.pdf
[maia3]: https://arxiv.org/pdf/2605.19091v1
[individual]: https://www.cs.toronto.edu/~ashton/pubs/maia-individual-kdd2022.pdf
[few]: https://www.cs.toronto.edu/~ashton/pubs/maia4all-preprint2025.pdf
[fewcode]: https://github.com/CSSLab/maia4all/blob/c20dd04125068394ca03f44b4132ddbe7837a5e3/RESULTS.md
[fewrepo]: https://github.com/CSSLab/maia4all/blob/c20dd04125068394ca03f44b4132ddbe7837a5e3/README.md
[errors]: https://doi.org/10.1145/2939672.2939803
[turing]: https://resolver.tudelft.nl/c3f56b82-85cf-4869-b182-490ae76f4d40
[trained]: https://doi.org/10.1002/smj.3512
[skill]: https://www.cs.toronto.edu/~ashton/pubs/maia-partner-iclr24.pdf
[value]: https://arxiv.org/pdf/2604.14465v1
[trace]: https://arxiv.org/pdf/2611.36459v1
[equal]: https://arxiv.org/pdf/2607.25655v1
[bins]: https://github.com/CSSLab/maia2/blob/f2a55e6d616907c092aad73cde7db9fbcb863515/maia2/utils.py#L80-L113
[inference]: https://github.com/CSSLab/maia2/blob/f2a55e6d616907c092aad73cde7db9fbcb863515/maia2/inference.py#L195-L243
[m2code]: https://github.com/CSSLab/maia2/blob/f2a55e6d616907c092aad73cde7db9fbcb863515/README.md
[uci]: https://github.com/CSSLab/maia3/blob/1e13597c42d4858b7cfd7cfdae01e297263364b2/maia3/uci.py
