# Measuring what a player's earlier games add

## Sample and chronology

The [public Lichess convenience CSV](https://github.com/gevorgmarg1/chess-game-dataset-lichess/blob/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212/games.csv) contains 20,058 rows from 2013–17. This is an exploratory reuse of old games. Other analyses may share players and games with it. The observations are accounts, with no assertion that accounts identify distinct people. There is no coaching assignment, feedback, clock trace or follow-up questionnaire.

We selected rated games with at least 20 plies, keeping the first occurrence of each game key. We retained a side at that game's recorded rating of 1100–1899 and kept unique move text within account. Among accounts with 20 or more such games we dropped move records shared across eligible accounts. After this step we required 20 games again. Games were ordered by recorded start time with a hash of the move text breaking ties. The first ten form the earlier block. Among the last ten, later games had to begin at least 24 hours after the latest recorded finish of the earlier block. At least five had to qualify. The median gap between blocks was 7.70 days. Some timestamps are rounded, and the within-block order can be uncertain.

The resulting 212 histories contain 4,170 distinct games. Of those histories, 187 have ten later games. The remainder have five to nine. The most common time control is 10+0, with 1,729 games. Having a later block is itself a selection criterion. These data may overrepresent active accounts.

## Which decisions count

Start with the position after the opponent's move, when the player is about to make ply 11 or later. The previous move must be a noncapturing, nonchecking move other than castling or promotion. Inspect the piece that just moved. Compare its attacks from its old square before moving with its attacks from the new square. Exactly one opposing knight, bishop, rook or queen must be newly attacked by that piece. The player must have a legal move with the target and a legal move with another piece. Require a recorded reply. Keep the first sampled occurrence per account of each board, side, castling rights and en passant state.

The geometry can include defended pieces, pinned attackers and positions where the piece was already attacked by another unit. The cue describes an option. It does not imply that running away is necessary or that the player noticed a threat. Moving the target includes using it to capture, check or counterattack. Playing elsewhere includes defending the target with another piece. The choice of opportunity does not use the player's reply.

## Labels and context

Stockfish 17.1 used one thread and a 1 MiB hash, cleared between searches. At a fixed 3,000 nodes per search, compare the strongest found move with the attacked piece against the strongest found move with another piece. If the recorded move was neither group's winner, search it independently at the same budget. Treat negative losses as zero. All scores are from the mover's perspective. Mate scores use 10,000 centipawns adjusted for distance. Restricted searches can disagree even about the same move. These are screening labels.

* **Move the target** records which piece moved, without a value judgment.
* **Large loss** means a recorded move scored at least 120 centipawns below the better group. A missed forced mate can exceed this threshold even if the continuation remains winning.
* **Choose the weaker group** applies only when the best scores in the groups differ by at least 120 centipawns. A player can choose the better group and still play a poor move in that group.
* **Directional correction** forecasts the same weaker-group outcome, using the player's tendency to move a target. A positive tendency raises estimated error risk when playing elsewhere is better and lowers it when moving the target is better.

A deterministic SHA-256 hash of the account index, game index and ply selected 1,800 decisions for a second pass at 18,000 nodes per search. We report both agreement across all labels and the fraction of initial positive flags retained. A separate check holds the 3,000-node context and earlier profiles fixed while replacing the large-loss labels on sampled later decisions. A deeper engine search is a sensitivity test. Either search may still miss a resource.

An additional search of the player's immediately preceding turn compares its strongest found move with the move played. The narrower continuation check keeps cases where the earlier move lost at most 60 centipawns and the current best score was within ±400. The opening check requires a different ECO code from all earlier sampled decisions for that account. Opening codes are used only to define this audit subset. They are never inputs to the forecast.

The pre-response features include both ratings, color, time control, ply, material, piece counts, target and attacker, defenders and attackers, legal options, checking moves, captures, whether the last player move brought the target to its square, prior loss, search scores and the gap between groups. They also include the original Maia network's policy mass and peak for each group, entropy, and probability on the two engine choices. The time control is available but remaining clock time is unknown. [Model code](models.py) defines the exact transformations and interactions.

The original [Maia networks](https://github.com/CSSLab/maia-chess/tree/master/maia_weights) were evaluated from the game history through the opponent's move. We used 1100 below a rating of 1300, 1500 from 1300 to 1699, and 1900 above. The legal move softmax used temperature one. The rapid computation used a local NumPy implementation checked against the Leela Eigen binding at one sampled position per history, with 35, 130 and 47 boards in those bands respectively. All 212 top moves agreed. The maximum absolute difference on any sampled move probability was 0.0000275. The replication script uses the official binding directly, so small score differences are possible.

## Forecast and control comparisons

A deterministic hash of the earlier games partitions accounts into five folds. For each held-out fold, three separate standardized logistic regressions with L2 penalty and C = 0.1 are trained on the other four folds' earlier games. These models forecast both earlier and later observations for the held-out accounts. A person's own outcomes never train their context model. Later games from any account are absent from fitting. This is chronological within person. The early games of one account can occur after another account's later games in calendar time.

For each held-out account we then estimate one shift in log odds using only the earlier observations and the fixed forecasts for that person. The penalty corresponds to a centered normal prior with standard deviation 0.35 in log odds. For the directional correction, the estimated shift from moving the target is applied with a sign determined by the better group. Every other shift has the same sign across positions. A constant shift cannot change the ordering of a player's exercises. For an exploratory selection test, choose the one later position per player with the highest predicted weaker-group error risk. Compare the plain forecast with the directional correction before reading the actual response. This test asks about historical retrieval, not an intervention.

Each player's later mean natural-log loss receives equal weight. Positive gain means the history update reduced loss. The paired 95% intervals use 5,000 player resamples with fixed fitted models and a fixed seed. Brier scores are also reported. For a matched comparison, sort by average early rating across sampled decisions and form groups of six, merging a final small group. Apply every other member's shift in place of the person's own and average the resulting losses. For that contrast, resample whole rating groups. The intervals omit model refitting and multiple-comparison adjustment. The comparisons share outcomes.

The main sample, hypotheses, estimates and score thresholds were specified locally before scoring. This was not a registered or externally blinded experiment. Additional analyses are exploratory. These include smaller shifts, a different context model, omitting Maia, a 200-centipawn threshold and estimating how strongly to use each shift by testing games 1–5 against 6–10 in other accounts' earlier blocks. [The sensitivity code](stress.py) uses a second split of the training accounts to estimate the offsets, with one multiplier per task constrained to [0, 1]. These auxiliary checks cannot substitute for an independent replication.

## The separate search for paired drills

The [pair search](reversal.py) uses every earlier and later combination within an account, requiring different ECO codes and opposite better groups at the 120-centipawn threshold. Both decisions must meet the narrower continuation rule. The next filters match the type of target, then the type of attacker. Finally, on each board the summed Maia mass for the weaker group must reach 15%. This last threshold is an exploratory screen for a plausible choice. It was not optimized on teaching outcomes.

All 68 distinct positions in the 36 pairs that passed were checked at 18,000 nodes per search. Both positions had to keep their better group, score gap, previous-move quality and current evaluation conditions. This selected audit is separate from the hash sample. Account coverage counts anyone with at least one pair. A subset also requires the player to have selected the weaker group on the earlier board. With or without an earlier error, these counts describe exercise supply after the games have been played.

## Reproduce the checks

The standard-library check starts from [reduced outcomes](reduced.json.gz) and recomputes the personal updates and comparative scores in [results.json](results.json). The nested lists contain rating neighborhoods in shuffled order, accounts in shuffled order, earlier and later blocks, then shuffled opportunities. Each row gives whether the target moved, the large-loss flag, the better group (+1 target, −1 other, 0 below the threshold), the narrower continuation flag, the new-opening flag and three cross-fitted context log odds. The third log odds value is unused on rows below the threshold. There are no boards, game keys, account names, ratings or dates. The separate [reduced audit](audit.json.gz) holds shuffled low- and high-budget category flags for the 1,800 hash-sampled positions, plus the deeper search depths, a block indicator and the piece-choice flag. For the paired-drill counts it contains independently shuffled account totals at each step, with the number of qualifying pairs and those preceded by a weaker-group choice. The reduced check recomputes the outcome, comparison, audit and supply tables. It relies on the stored engine and model outputs. Full replication is needed to rerun the engines and refit the models.

```sh
python3 -B check.py
```

The composed examples require the Python chess library. Both scripts enumerate legal responses, check a construction from the standard starting board and verify the included PGNs. The optional engine flags recreate the model and search results.

```sh
python3 -B pair.py
python3 -B transfer_check.py
python3 -B pair.py --stockfish /path/to/stockfish --weights /path/to/maia-1500.pb.gz
python3 -B transfer_check.py --stockfish /path/to/stockfish --weights /path/to/maia-1500.pb.gz
```

The [full replication](rebuild.py) uses Python 3.12, chess 1.11.2, pandas 2.2.3, NumPy 2.3.5, SciPy 1.17.0, scikit-learn 1.8.0 and lczero-bindings 0.1.0 with the Eigen backend. It needs the local CSV, Stockfish and the original Maia weights. It prints aggregate JSON only. The full run is CPU intensive. It uses neither accounts nor online services.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 -B rebuild.py \
  --csv /path/to/games.csv --stockfish /path/to/stockfish \
  --maia1100 /path/to/maia-1100.pb.gz --maia1500 /path/to/maia-1500.pb.gz \
  --maia1900 /path/to/maia-1900.pb.gz > my-results.json
```

| Local input | SHA-256 |
|---|---|
| CSV | `e7aadff104a610afb5403caf81c1461babecb0dc87760ff5eea7dc0e7a4a8129` |
| Stockfish 17.1 executable | `38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6` |
| Maia 1100 | `e1cf1cd0c96b8a4fa6a275f4b9fd54ed1ffebf9fe44641b9fceded310e9619c4` |
| Maia 1500 | `35ab6f20421d59e1df3b17c5a5016947af4c6761368ef84044a9a9c7619a9a00` |
| Maia 1900 | `e2f565f42d7cd9f122557e6dc4eb84e5bbaedceda1d404dc485d3611c7c97a12` |
