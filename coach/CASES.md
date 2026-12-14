# What the votes missed

Three questions belong on separate score sheets. **Is the answer true on the board? Could this Coach establish it from the evidence it received? Did the answer settle the player's concern?** A learner's later play needs its own measurement. The examples below are a retrospective audit. The [original votes](data/ratings.csv) stay unchanged.

## The four questions behind the apparent improvement

**R2-03 · Which piece takes?** The learner asks about taking on b5 near an exposed king. Both the board-only and app-brief answers choose a pawn without explaining why the other capture differs. The line tool and structured inquiry address the ambiguity. After `cxb5 cxb5 Nxb5`, White is a pawn up. Start with `Nxb5 cxb5 cxb5` and White has paid a knight for two pawns. One clarification could also have identified the intended move. No second turn was scored.

**R2-08 · What can a pinned pawn do?** The pawn on f7 is the only attacker of g6, so `Kg6` is illegal. Both simpler methods say the pawn cannot legally move. Try `Kg5 fxe6` and the pawn takes the bishop pinning it. All three judges flagged both blanket statements. One of three flagged the line method's “if the pawn moved”. The richer method said “if that pawn captured on g6”. This is an argument for checking a particular move before teaching a rule.

**R3-09 · What was won?** After `Nxe4 Nxe4 d5 Bd3 dxe4 Bxe4`, each side has lost a knight and a pawn. The app reported a knight for a pawn in just the last two plies, and the reverse balance starting with `Bd3`. No result covered the entire exchange. The base answer described the recovery and accurately noted the missing total. All four judges marked it unresolved. The counts answer explicitly concluded material was level and earned four full scores even though the instructions required an applicable engine result for that claim. Counts of legal moves supplied no such evidence. Compute the balance from the two requested boards if the learner asks for a total.

**R3-14 · Why attack d4?** The original reply named the base of the pawn chain but left the e5 connection implicit. Only one judge accepted it. All three variants explained that d4 supports e5. This is true. No supplied move-effect fact named e5. Even a complete legal list cannot contain a White capture from d4 onto its own e5 pawn. A direct attack relation or permission to derive it from the board would support the explanation. This question and R3-09 account for the entire seven-vote difference between the base and each variant.

## Round 4 exposed three different failures

| Case | What happened | What the evidence supports |
|---|---|---|
| R4-01 | All judges flagged “undefended” in the base answer. The revision avoided it and earned one pass. | After `Nbd2 Ng4`, the king on g1 guards f2. A capture on f2 would be protected by the bishop on a7. The king cannot take back. With `h3` first, `hxg4` is available. If developing first, `Re2` is a concrete response to investigate. |
| R4-04 | Both chose White and said the rook exchange was reasonable. Neither earned a pass. | After `Rxc1+ Kxc1`, e4 supports the knight on light d5. The dark-squared bishop on g7 cannot exchange for it there. Its own e5 pawn obstructs its diagonal. White can bring the king toward c3. A best-move label alone leaves the bishop-versus-knight question open. |
| R4-13 | Every judge flagged both replies. Both received a fact naming the wrong extra piece. | After `Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8` Black has a **knight for a pawn**. Each side retains a bishop and two rooks. Black has two knights and six pawns to White's one and seven. `Qd2` was forced. After `Bxd2+`, `Kd1` was also legal. |

The separate [source audit](data/source.csv) flagged defects in both builds on R4-09 and R4-10. It missed the upstream problems on R4-01 and R4-13. Conversely, it flagged both answers on R4-07 for going beyond the supplied evidence about en passant timing. All eight chess ratings passed. The double step was recent enough, but vacating g5 and removing the pawn on f5 would expose the king on h5 to the rook on a5. The hypothetical capture is illegal.

Even unanimous resolution allows omissions. Both R4-02 answers explain why `bxc3` recovers a piece. Neither mentions the new support for d4 or White's half-open b-file. On R4-16 both use a different king route from the key. Tablebases confirm the illustrated `Ke5` defenses also draw. Reward equivalent solutions and retain partial-credit details.

## What can the board settle on its own?

A retrospective [inventory of all 52 questions](data/coverage.csv) separates immediate facts from conclusions that require additional work. [direct.py](direct.py) constructs [11 answers](data/direct.jsonl) from the starting position, selected move, a hand-chosen operation and sometimes a move or square named in the question. It reads neither reference lines nor prior answers to construct the text. Routing, proof limits and templates were chosen **after** seeing the cases. This is a feasibility probe. There was no blind judgment of these new answers.

| Available proof | Questions | Limit |
|---|---|---|
| Direct rules and king safety | R2-08, R3-05, 07, 12, 13 and R4-07 | Prove an attack, a transit rule, mate or the effect of removing a pawn. No move ranking. |
| Short search without evaluations | R1-04, R2-12, R3-02, 08 and R4-14 | Find a forcing line or rule out an immediate threat. Failure to find a line in this restricted search proves nothing. |
| Additional work left open | 19 branch comparisons, 10 strategic explanations, 7 endgames, 3 hints, 2 uses of prior history | Some admit other exact solutions. This experiment assigns no requirement for a language model to the remainder. |

The eight direct examples in rounds 3–4 also earned all 32 passing votes with the original app. Those eight answers used 13 tool attempts, 21 initial and eight additional distinct search keys summed by case, and a projected 127,168 input bytes with fresh instructions. A direct route could avoid a call when the player's action already specifies the operation. This calculation assumes perfect routing and no extra preparation cost.

**What is lost by compressing evidence?** The table tests 1,071 possible requests to take a particular piece from a particular origin. The two upper rows are deliberately unsafe shortcuts. The app did not issue these wrong answers.

| Decision on an ordinary capture | Correct | False yes | Abstain |
|---|---:|---:|---:|
| Say yes if anybody can take the piece | 998 | 73 | 0 |
| Say yes if the corresponding group can take it, king or other | 1,058 | 13 | 0 |
| Use group counts and geometry, abstaining on mixed groups | 1,042 | 0 | 29 |
| Check the exact origin and destination | 1,071 | 0 | 0 |

A group decision is justified if zero moves in that group work or all geometrically possible ordinary captures in it work. On the tested boards, no extra en passant or promotion options affected those counts. Preserve their special handling elsewhere. A similar shortcut fails when extending a mating line to every branch. Using just the listed finisher fails on 18 of 116 legal defenses over 49 boards with multiple replies. A different mate was available in each of the 18. The app's move generator and python-chess independently agreed on all tested legalities and mating finishes.

## Should a ranking disagreement trigger deeper search?

On R3-07, the player asked for a legal reply. The app ranked `Kf5` first, while the independent Stockfish 17.1 check at 36,000 nodes chose `Kd4`. Both are legal. Three answers volunteered that `Kf5` was best. The base reply stopped at legality, which answered the question.

A retrospective intersection found 79 independent search probes in rounds 3–4 with an exact matching board in the app's five-line cache. The first-listed move differed 21 times. Three repeated boards across the two rounds reduce this to 20 or 21 of 76, depending on which independent probe is kept. Nineteen of the 21 alternatives were already on the app's list. Twelve were within ten centipawns of its top choice on its own scale. In all three differing positions with five pieces or fewer, both moves drew under tablebase play.

The searches differ in build, budget and number of variations. Neither one establishes a general error rate. Before paying for another search, ask whether changing the first-ranked move could change the learner's decision. Spend that effort on a contested consequence, such as a refutation that might disappear, and identify close alternatives as candidates.

## Technical checks the app can run without a model

**Separate the starting position from the branch.** In R4-09 the player named `Nxb5` and `Bxb5` after castling and a pawn push. The original brief marked quiet `Nb5` and `Bb5` on the starting board as requested. Both answers used the correct branch. The tightened parser saves two initial searches for each recorded question set here. In R3-02 that parser also refuses `Bxh2+` after `h3` because h2 is empty. The legal move is `Bh2+`.

The richer inquiry method showed where the comparison helps in R2-09. On the initial board, `Bb4+` permits four replies, including `Nxb4`. After `Nxd5 Bxd8`, the same `Bb4+` forces `Qd2`. These were two actual tests inside one structured request. A simpler line tool can also reach both boards, using two queries.

A structured move passing the app's guard still leaves a question about its origin. In two hypothetical checks on the round 3 list condition, the guard retained `c3b5` in R3-01. The tool had named it as a capture elsewhere, while the move being discussed was the quiet `Ncb5`. It stripped `c6d4` in R3-14 even though the extra legal list included `Nxd4`. The list established legality, while the app allowed only engine-backed moves in this field. Neither probe altered a scored reply. Attach a board and purpose to every proposed move.

**Check causes as well as counts.** In R3-13 the source said the same pawn was taken on d5 and d6. All four answers gave the correct account. It is removed from d5 and the capturing pawn lands on d6. Move the rook from f8 to e8, as in R3-07, and the same attempt exposes White's king. Both boards have five legal answers to check. One has four king moves and the other has five.

In [P-01](data/pins.jsonl) the c5 pawn is pinned by a bishop. Its attempted en passant capture would land on d6, still blocking the same diagonal. The actual obstacle is a rook checking from c7. Removing that rook in P-02 makes the capture legal. Merely detecting a pin cannot explain the refusal.

**Count pieces by type and track promotions separately.** A secondary audit used depth-14 searches from 1,315 selected decisions in a separate public game sample. The positions were selected by ten policies on 256 games. Both before and after boards contribute candidate lines. Of 12,822 records, 12,772 distinct triples of full position, candidate line and score remained. Candidates are correlated. These counts measure code exposure on this sample.

- The app classified 139 outcomes as mates. All other 12,633 selected line prefixes matched independent material deltas at `5a4046a`, including surviving promoted pieces. Only 1,481 met the app's criteria for reporting a material result.
- Cancelling identical pieces before equal-valued minor pieces corrected 65 role balances relative to `3503334`, including 39 reportable ones. R4-13 illustrates the defect.
- Twenty-two reportable prefixes included promotion. Eleven retained a promoted piece. The later fix changed exactly those eleven reports without changing prefix length or eligibility. Three examples had no capture at all. R4-10 provides another clear illustration. In `Kf4 h1=Q` Black promotes, while the former text said White gave up a queen for a pawn.
- Of 2,750 attack or exposure records, 113 named a geometric guard unable to recapture. Independent tests checked 2,729 recapture claims, including 396 after a hypothetical turn change. For 21 records the side to move was in check and the audit verified geometry only.

These checks cover the named calculations. A stable answer about a short exchange need not evaluate a later tactical resource or explain the long-term plan.

## When a key needs correction

In R2-11 the original key suggested leaving the sixth rank as soon as the pawn reached e5. In the example `Rb6 Kf5 Ra6 e5 Ra2 Rh7+ Kf8 Kf6 Rf2+ Ke6`, the king can still find shelter on e6. That line draws. The more robust teaching cue is to keep the king out until the pawn occupies e6, then check from behind on a safe rank. The supplied later-switch line draws too. The original votes remain visible.

Smaller errors also survived. In R2-05 the board answer understates the advantage after its `...Qg5` continuation by a knight. In R2-10 it reverses both square colors while correctly predicting a draw. The bishop on d3 is light-squared and h8 dark. A zero in the material-error column means the judge did not flag an error serious enough to change the decision.

[Return to the chapter](README.md) · [Reproduce the checks](METHODS.md) · [Reference lines](data/key.jsonl) · [Selected material changes](data/material.jsonl)
