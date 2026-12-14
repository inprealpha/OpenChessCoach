# Return Match

**An opponent can teach by choosing which decisions come back.** In a private practice game, let the bot prefer a plausible reply that creates a familiar pressure. Keep the board quiet. Give the player every legal way out. If the decision actually occurs, the coach can show one consequence after play. A future game should sometimes punish the shortcut that worked last time.

[Play offline](return-match.html) · [Six annotated chess examples](return-match.pgn) · [Reproduction files and browser checks](return-match-lab/README.md)

The working demonstration uses constructed positions. It checks chess decisions, the feasibility of changing the opponent’s move distribution and the limits of learning from a small number of interactions. **It has no human learning results.** The proposed months-long system below extends beyond the demonstration.

## Start here

Open the HTML in a browser. Play the white pieces by tapping a piece and destination, dragging, or using arrow keys and Enter. White gets three turns unless the game ends earlier. The final position is scored assuming perfect play from there. No engine installation or account is needed.

1. Black has just played **…Rd8**. Take the rook with **Rxd8+**. After **…Kxd8**, play **Kc6**. After **…Kc8**, push **d7+**. The result is a draw with best play. Continuing **…Kd8 Kd6** would be stalemate.
2. Tap **One square changes the trade**. The board rewinds to the exchange. Switch from **On d5** to **On c6**. The same pawn now has an escort.
3. Choose **Next match**. Try **Rxd8+ Kxd8 d7 Ke7 Kc7**. This time White has a win. If you play **Kb6** instead of **d7** and finish the game, the coach offers a pawn ending next. You found the exchange and needed a different kind of practice afterward.
4. The most revealing experiment is under **Match options → Start a move earlier · A**. Choose **Deliberate return**. Play **Rb8+** and the bot blocks with **…Rd8**. Start again with **Another defense** and the same check meets **…Kf7**. Or play **Kc6** immediately. The planned decision never occurs. It contributes no success or failure on that skill.

All three of the last starting paths preserve White’s theoretical win through the first move. In the actual decision with the king on d5, **every rook retreat from b1 through b7 wins**. Capturing only draws. With the king on c6, **only capturing wins**, and **d7** is the only winning follow-up after the recapture. The player can carry one question into the next game.

> After the recapture, can my king protect the pawn’s next step?

That question is local to this example. A stronger habit is to picture the position after the exchange and find the first useful move there. In examples 3 and 4 of the PGN, keeping the rooks for one extra move can let the pawn advance before a different exchange. Moving the king changes both its route and which rook it protects. A one-piece edit can change several chess facts at once.

## What the player experiences over a month

Imagine a player who mainly plays five-minute games. They have agreed once to let their private practice opponent revisit earlier decisions. The product can also work for a player who declines every practice opponent, though it has less control over which decisions recur.

| Moment | Experience | What the coach can responsibly conclude |
|---|---|---|
| Monday, after a completed game | The ordinary result stays on screen. One optional line reads “You traded into a pawn ending. Your king was one step short.” | One verifiable result. No diagnosis of what the player believed. |
| Wednesday, in a private game they already chose | The opponent quietly blocks a check, allowing a rook trade. The player finds a winning retreat. There is no prompt, arrow, pause or chime. | The decision went well in a deliberately selected setting. The selection itself makes this weak evidence of transfer. |
| Saturday, after another completed game | The player made the right trade but pushed the pawn too late. “The trade worked. One move later, d7 was still needed.” They tap once to flip the king, then close the game. | The exchange and the conversion get different records. A blanket warning against trades would teach the wrong thing. |
| Two weeks later | During an ordinary unassisted game the player again has a genuine exchange choice, on another file with different pieces behind it. The coach sees the game only after it ends. | Record a fresh opportunity, the choice and the follow-through. Keep the time control, clock pressure and position family attached. |
| End of month | If there is enough evidence, give a concrete observation such as “Twice this week you kept the rook until your king could help.” Otherwise say nothing. | A successful episode can be acknowledged without declaring mastery or crediting the coach. |

**Budget for the ordinary session.** Aim for zero extra taps during a game and one optional sentence in the natural gap afterward. A 12–18 word observation takes roughly 4–6 seconds at 180 words per minute. A voluntary comparison can take another 5–10 seconds. A return from a familiar position costs three real chess decisions, perhaps 15–45 seconds at 5–15 seconds per decision. These are design assumptions to measure. Never add the short game automatically to an external rematch queue.

A practical initial limit is one unsolicited postgame observation per three eligible sessions, one topic at a time. Two dismissals can cool that topic for a week. Offer **Quiet games**, **Sometimes revisit my games** and **Forget this example**. A player who chooses a new game immediately has given useful information about timing. That action says very little about chess knowledge.

The motivational reward is recognition of agency. “You let the attack pass and then traded” names a choice the player actually made. A coach can also notice a good decision in a loss. A habit that needs a losing position to be rehearsed should never cause a real game to be manipulated.

## Three other teaching moves worth testing

These are alternatives for distinct problems. Start with one per session and compare each against leaving the ordinary game alone.

| Observed difficulty | Change to the next private game | What would count against it |
|---|---|---|
| The player repeatedly misses the opponent’s plan after an exchange. | **Switch sides.** A single optional rematch button puts the player on the opponent’s side two plies before their own decision. If the position recurs, the bot can play their old move. Now they get to exploit it. Leave the game free to diverge. | They can punish their own old move but still miss the threat from their usual side in a fresh position. |
| The player can solve the position after the game but rarely invests time at the right moments. | **Give them one pause.** In private timed practice, the player can stop their own clock once for ten seconds. No engine runs, and the control never lights up around an important move. Later remove the pause and check whether they budget time differently. | Correct choices improve only while the extra time exists, or the rest of the clock suffers. Timing alone cannot tell us what they noticed. |
| A correct choice looks indistinguishable from luck or a memorized move. | **Let the claim expire.** After a successful game, offer a single optional “I saw that” beside the specific consequence. Hold the celebration until the same consequence is handled in a genuinely different game. A later miss calls for a narrower example, never a rebuke. | Tapping the claim predicts engagement alone. Drop the tap if it adds no information beyond move history. |

## How to build it around a player’s own games

**1. Save a decision and its consequence.** From a completed game, store the position immediately before the pressure, the move sequence, the clock if available, all credible alternatives, the opponent’s plausible responses, and a verifiable change after the recapture. Examples include an opened file, a newly attacked square or a passed pawn losing its escort. Preserve the particular position as the player’s example. Keep any generated cousin explicitly labeled as practice.

**2. Separate the decisions.** Was an exchange available? Was it taken? Was the resulting ending favorable? If favorable, did the player find its next required action? A missed follow-up after a good exchange should shift the next encounter to conversion. A reasonable alternative, a forced move, a flag, a disconnected game or a line the player never reached must not count as a missed opportunity. One incident under low time is a hypothesis. Repeated independent occurrences deserve more weight. Do not assign an internal belief from a move alone.

**3. Let the opponent create a chance.** In a private bot game, obtain a distribution over legal opponent moves. With no model, use an authored shortlist or leave the opponent unchanged. Check the baseline and candidate choices using a local engine, exact endgame results where available, and obvious practical defects such as an undefended piece or immediate mate. Prefer an opportunity only among plausible moves of comparable quality. The player can still avoid the whole theme. Use the usual reply if the extra computation misses the ordinary opponent’s time budget.

**4. Check the boundary.** Each positive example needs a plausible situation where the same action fails. Record the reason the answer changed, plus any collateral change. Build from reachable game continuations when possible. A literal board edit is suitable for explaining a contrast after play. It is weak evidence of transfer. Split training and evaluation by opening branch, position family, transpositions and reflections. Keep a separate pool of fresh opportunities in ordinary games.

**5. Spend attention on one consequence.** A general AI coach can phrase a verified fact or choose between a short question and a statement. Supply a small record containing actor, before/after squares, legal continuation, supported alternatives and level of certainty. Check every referenced square and line against the record. In unclear middlegames describe the visible change and leave the verdict open. Skip the message if the fact cannot be checked. No language model is needed on the move path.

**6. Separate preference, performance and treatment effect.** The first can change immediately on a dismissal. The second needs real eligible decisions, split by when the action helps and hurts. The third needs a comparison with what would have happened under a different teaching choice.

### A second example from ordinary chess

The constructed Sicilian Dragon line in the PGN reaches this position through ordinary development.

```text
1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6
5. Nc3 g6 6. Be3 Bg7 7. f3 O-O 8. Qd2 Nc6
9. Nxc6 bxc6 10. O-O-O Rb8
```

A useful postgame line would be “Your exchange moved the b-pawn away. Now the rook can see b2 beside your king.” An optional flip shows the b-file before and after the recapture. The b-pawn also reaches c6, where it supports a possible …d5. The last two moves illustrate the mechanism. Neither is forced, and the engine’s entire evaluation cannot be attributed to the b-file.

The next private opponent could create another exchange where the reply opens a file. Later, let the same player use a newly opened file **for** their own rook. An even better counterexample is an exchange that concedes a file but wins something concrete. The skill is predicting the recapture’s consequences. Penalizing every exchange would miss that skill entirely.

## What the experiments established

### How much can an opponent change exposure?

A fixed-seed search sampled 250,000 starting tuples, explored nearby squares and generated **4,717 paired contrasts**. In each pair a one-step change of White’s king reverses the result of the offered exchange between a draw and a win. Only **46 pairs** additionally require the trade as the unique winning action on one side. The selected roots are all theoretically winning for White. They are deliberately unusual and many are related. A legal constructed state may be hard to reach from a player’s opening.

For each of the 92 selected positions I ran the local Maia-3 5M adapter at three symmetric rating settings. Give the target reply mass *p*. If it is outside the top three moves or below 8%, leave it alone. Otherwise increase its mass to the smallest of twice *p*, *p* plus 20 percentage points and 90%, never reducing an already higher value. Rescale the remaining moves in proportion. The baseline uses the unmodified distribution. These are exploratory constraints. The **Deliberate return** mode fixes the move for demonstration. **Gentle nudge** implements the adjusted distribution at 1300 and **Unchanged Maia sample** implements the baseline.

| Rating input | Base chance of target reply | Adjusted chance | Positions changed | Model takes when trade draws | Model takes when only trade wins |
|---|---:|---:|---:|---:|---:|
| 900 | 27.02% | 41.91% | 75 / 92 | 56.80% | 56.00% |
| 1300 | 24.57% | 35.10% | 66 / 92 | 68.02% | 67.81% |
| 1800 | 23.10% | 27.86% | 27 / 92 | 66.49% | 69.06% |

Those are exact averages of model probabilities on the selected inputs. The endgame inputs use short histories padded with the earliest position. Human success and model calibration on these examples remain unknown. At 1300, the nearly identical capture rates make it particularly easy to reward an unconditional trade habit by accidentally testing only one direction. Grouping by the two resulting pawn endings and file reflections leaves just **18 groups**. Equal group weighting changes exposure at 1300 from **22.59% to 32.15%**, a similar direction.

Allow the player to choose a move earlier and the result changes again. In the first example, when both sides are modeled at 1300, the chance of **Rb8+ followed by …Rd8** is **12.21%** under the ordinary first reply and **20.77%** with the nudge. A player who chooses **Kc6** never gets that decision. Counting the entire game as a missed trade would bias the teaching record.

One more practical defect appeared during testing. A reply that is still theoretically losing can allow immediate mate while another losing reply makes the player work. The compiler now avoids an immediate mate within a tie when possible, then considers immediate material and other simple tie-breaks. Win/draw/loss equality alone is insufficient for a satisfying opponent.

### Does the opportunity show up in ordinary openings?

I authored 18 textbook opening lines and took each distinct Black-to-move board on moves 4 through 12 outside check. For each position, look for a quiet nonchecking minor-piece, rook or queen move that allows an equal-class immediate capture with a legal recapture. A bishop and knight count as the same class. Then check the move with Maia at 1300 and Stockfish 17.1.

| Screen | Positions remaining |
|---|---:|
| Distinct eligible prefixes | 153 |
| Some structurally possible offer | 123 |
| At least one offer in Maia’s top three with at least 8% mass | 22 |
| Offer cost at most 35 centipawns and root within 150 centipawns of equality | 14 |
| Immediate capture also costs White at least 50 centipawns | 4 |

The engine screens ran at 16,000 and 80,000 nodes. All 14 candidate roots were rechecked at 320,000 nodes and all four gaps survived. Two are successive positions in the same Dragon line. In the example above **…Nc6** had 53.98% modeled probability. The signed estimated costs of **Nxc6** were 71, 100 and 76 centipawns respectively. These are finite-search measurements. A centipawn gap alone supplies no strategic explanation.

Averaged across **all 153 boards**, the probability mass assigned to those four offers went from **0.68% to 1.09%**. Even the broader set of 14 offers went from only **2.02% to 3.48%**. This is a deliberately narrow detector on hand-selected lines. Positions are correlated. These averages apply only to the sampled boards. A bot that chooses a different move also changes which positions occur next. Estimating the effect per game would require following those trajectories.

**Product implication.** Use ordinary private games opportunistically. When a player actively wants another quick game, offer a return one to three moves before a personally meaningful decision. A narrowly targeted bot that starts every game at move one could wait a long time for its lesson. A player who declines extra games still gets the occasional observation after normal play.

### Can the coach learn which teaching method works for one person?

A small exact calculation exposes a failure mode. Suppose one player supplies **24 clean delayed opportunities** in six months. Split them equally across two formats and two directions of the same decision. Pretend every outcome is independent, a generous simplification for repeated learning. In the control, both directions succeed 55% of the time. In the benefit scenario a new format improves both to 65%. In the harm scenario it reduces both to 45%.

| Selection rule | Choose beneficial format | Choose harmful format |
|---|---:|---:|
| Pick higher immediate replay accuracy, assuming 85% versus 60% replay accuracy in either world | 91.8% | 91.8% |
| Pick higher delayed success, breaking ties randomly | 69.0% | 31.3% |
| Require no observed decline in either direction and five more successes overall | 8.2% | 0.9% |

The last threshold is a sensitivity example. The figures come from enumerating binomial outcomes under **invented probabilities**. They illustrate a trade-off between chasing noise and failing to adopt a useful format. A format that makes the player trade too often can also improve one direction by 20 points and hurt the other by 20, disappearing in the average. Real dependence, missing opportunities and carryover make individual attribution harder still.

**Personalize the topic, level of help and timing locally. Test teaching methods across consenting players.** With strictly local data, keep any individual preference claim modest. The demo uses first encounters, a simple smoothed success fraction for each direction and a 65% chance of the weaker direction when scores differ. After its first explicit contrast it mixes the order and avoids recently used positions where possible. Replays are excluded from fresh evidence. This is a scheduling heuristic, with no long-term memory or causal claim.

## A trial worth running

Start with a pilot that counts reachable opportunities, skips, time and ordinary-game return rates. For a subsequent efficacy trial, assign consenting players to ordinary practice or adjusted opponent choices, with balanced starting positions and equal playing time. Separately randomize whether an eligible completed game gets the brief contrast or silence. Keep teaching assignment stable within a player and topic long enough to avoid immediate crossover. Use different topics or a between-player design for lasting effects. Log the assigned treatment and its probability before observing the response.

- **Primary outcome.** A delayed, unprompted, previously unseen opportunity 7–21 days later. Use a balanced score across appropriate exchanges and appropriate refusals, with conversion tracked separately. Require a second check around day 42 before calling the effect durable. These are proposed trial windows.
- **Keep the denominator.** Report assignment, availability, offer reached, response, follow-through, follow-up missingness and ordinary-game return. Players can avoid a situation as a result of treatment. Comparing only people who reach it can reverse the conclusion. Use a common, independently scheduled private-game probe where acceptable, report nonparticipation separately and test missing-outcome sensitivity. Analyze ordinary completed games as the ecological check.
- **Guardrails.** Track added seconds, dismissals, unwanted games, both directions of false use, basic move quality elsewhere and whether the opponent feels artificial. Predefine a meaningful improvement and a tolerable decline for each direction before looking at efficacy. Use the pilot to size a player-clustered comparison. Stop or revise if replay accuracy rises while delayed decisions stall, or if ordinary play suffers.
- **Fair play and consent.** Run opponent shaping exclusively inside explicitly selected private practice. For external human games, process completed records only. No coaching, analysis overlay, prompts, board monitoring or move entry during active play. Keep raw games local by default, offer deletion and require separate consent for trial data. [Lichess’s fair-play policy](https://lichess.org/page/fair-play) illustrates why this separation matters.

## Evidence and implementation notes

The design borrows hypotheses from [Roediger and Karpicke’s retention experiments](https://doi.org/10.1111/j.1467-9280.2006.01693.x), [Kornell and Bjork’s category-learning work](https://doi.org/10.1111/j.1467-9280.2008.02127.x) and [Pan and Rickard’s transfer review](https://doi.org/10.1037/bul0000151). Their tasks and populations differ from ordinary chess play. [Charness and colleagues](https://doi.org/10.1002/acp.1106) found that serious study was a strong correlate of chess skill in tournament players. How much the proposed low-effort format can achieve remains an open empirical question. [Klasnja and colleagues](https://doi.org/10.1037/hea0000305) describe randomization at repeated opportunities for studying adaptive interventions.

The offline artifact contains six paired positions, two earlier starts and six conversion starts. A complete replay of its decision graph checked **6,433 White decision nodes, 72,279 White move edges and 9,804 subsequent Black replies** using [Syzygy WDL files](https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/) with [python-chess](https://python-chess.readthedocs.io/en/latest/syzygy.html). The graph includes all four promotion choices. Only initial reply distributions use stored [Maia-3](https://github.com/CSSLab/maia3) probabilities. Later bot moves use the compiled results. It is a short, adjudicated game format without PGN import or a live model.

In a 393 × 659 CSS-pixel WebKit viewport at 3× device scale, the board measured 361 pixels in play, 320 on the result and 288 with the comparison expanded. All stayed in view. Chromium desktop checks covered the denser move ledger, dragging and keyboard moves. Physical iPhone testing remains open. The reproduction directory includes scripts, recorded model outputs, engine results and interface source. The restrained blue background and central object drew inspiration from [fromT via One Page Love](https://onepagelove.com/fromt). All chess-piece vectors were drawn for this demonstration.
