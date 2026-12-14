# What can a player do a week later?

**“White plays Ra8. Can Black get out? Show me.”** Let the player commit, move a king one square and ask again. Two nearly identical positions can teach something a long engine line can easily hide.

| Before White moves | Play it out |
|---|---|
| White king on **g6** · `6k1/8/6K1/8/8/8/8/R7 w - - 0 1` | **Ra8#**. The rook covers the eighth rank. The king covers f7, g7 and h7. |
| White king on **f6** · `6k1/8/5K2/8/8/8/8/R7 w - - 0 1` | **Ra8+ Kh7**. Black has exactly one legal move. The white king no longer covers h7. |

Hide the checkmate symbol, arrows and game-over banner. Ask which escape square changed. If the player needs a hint, reveal h7, let them move the king and then remove the hint. The [rules check](check.py) settles both answers without an engine. A good place for a [move model](models.md) comes later, when there are many replies and only time to practise one.

## Why ask for a reason?

In a randomized study of **45 students who knew no chess**, learners studied the rules and ten king-and-rook endings. One group predicted White’s moves, explained their thinking aloud, then explained any difference from the computer’s move. On five new starts against the computer they averaged **3.00 checkmates**. Prediction alone produced **0.87** and observation **1.33**. The explanation group outperformed both. The difference between prediction and observation was inconclusive.

That makes “Why that move?” and “What changed?” worth trying. The learners generated the explanations themselves. They had three roughly 90-minute sessions within a week. The study leaves open how much a three-minute task, a private answer or a caption supplied by a model would help. [De Bruin, Rikers and Schmidt, 2007](https://doi.org/10.1016/j.cedpsych.2006.01.001) · [Dissertation, ch. 4, pp. 77–80, 84–85, 91–92](https://repub.eur.nl/pub/8144/proefschrift_de_bruin_final2.pdf#page=77)

A separate randomized queen-mate study with **73 novice undergraduates** varied two instructions. Asking learners to judge their understanding produced no detectable benefit on the four final endings. Requiring them to select at least two of six moves for restudy did. With judgments, the reported mean percentages of checkmates were 37.5% for required restudy and 23.6% for free choice. Without judgments they were 43.1% and 27.6%. The required groups also practised more. A reasonable first design is to suggest one specific retry and make confidence optional. Whether people would return after a compulsory retry is an open question. [De Bruin, Rikers and Schmidt, 2005](https://doi.org/10.1002/acp.1109) · [Dissertation, ch. 5, pp. 97–101, 104–105, 108–110](https://repub.eur.nl/pub/8144/proefschrift_de_bruin_final2.pdf#page=97)

## What else should change the lesson?

| Observation | Design idea to test |
|---|---|
| Replacing a bishop with a knight changed which part of the board mattered. On correct trials the 17 experts spent longer on their first visit to relevant regions. The 24 unrated club players showed no clear early difference. [Sheridan and Reingold, 2014](https://doi.org/10.3389/fpsyg.2014.00941) · [pp. 2–4, Fig. 1](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2014.00941/pdf#page=2) | Ask for the relationship that changes. The study compared groups. It did not teach the novices to look like experts. |
| Four grandmasters saw AlphaZero continuations and then unseen puzzles on the same concepts. Their scores went from 0/12 to 5/12, 4/12 to 7/12, 3/12 to 5/12 and 6/16 to 7/15. [Schut et al., 2025, Human Evaluation, Table 2](https://doi.org/10.1073/pnas.2406675122) | Show a verified line, then test another board. The tiny sample, possible priming, varying puzzle difficulty and lack of a parallel control leave delayed benefit to club players unknown. |
| In a prose experiment with 120 undergraduates, rereading beat equal-time recall at five minutes, 81% to 75%. A week later recall practice won, 56% to 42%. [Roediger and Karpicke, 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x) · [Exp. 1, pp. 250–251](https://learninglab.psych.purdue.edu/downloads/2006/2006_Roediger_Karpicke_PsychSci.pdf#page=2) | Record immediate performance and delayed performance separately. Retrieving a prose idea is easier to define than recognizing a tactic on an unfamiliar board. |
| On Swahili–English pairs, one-week recall rose from 26% with consecutive repeats to 49%, 64% and 75% at short, medium and long spacing. Researchers detected no advantage of expanding gaps over equal or contracting gaps. [Karpicke and Bauernschmidt, 2011](https://doi.org/10.1037/a0023436) · [pp. 1251–1254, Table 1 and Fig. 2](https://learninglab.psych.purdue.edu/downloads/2011/2011_Karpicke_Bauernschmidt_JEPLMC.pdf#page=2) | Try one revisit. The gaps were intervening trials in one session. They cannot set a chess calendar. |
| In a randomized physics crossover, active classes scored higher on an immediate test and lower on perceived learning. The estimated differences were +0.46 and −0.56 standard deviations, respectively. [Deslauriers et al., 2019](https://doi.org/10.1073/pnas.1821936116) · [pp. 19252–19254, Tables 2–3](https://pmc-oa-opendata.s3.amazonaws.com/PMC6765278.1/PMC6765278.1.pdf#page=2) | Tell the player why the attempt matters. Ask whether the lesson felt worth repeating separately. Long-term participation was outside this experiment. |

Keeping games enjoyable matters too. In overlapping studies of selected Dutch youth players, reported serious study and serious play predicted ratings. Players still in national training reported greater mastery motivation than those who had left. The retrospective data cannot tell us what practice dose to prescribe or whether a leaderboard would help. [Dissertation, ch. 2, pp. 29–31, 40, 43 and ch. 3, pp. 53, 61–62, 67](https://repub.eur.nl/pub/8144/proefschrift_de_bruin_final2.pdf#page=29)

## Try it over ten days

This is a proposed feasibility check for one player. The dates, prompts and stopping rule are design choices. None of the studies above tested this tutor.

1. **Reserve the test before teaching.** Prepare two sets of six unseen positions after a rook check. Include three mates and three with one legal escape in each. Match material, side to move, edge and corner. Exclude lesson positions, rotations, reflections and duplicates. Randomly assign one set to baseline, shuffle each set and keep the balance hidden.
2. **Day 1.** Ask for “mate” or a move on each baseline board. Allow about 30 seconds. Record the first attempt, including an illegal one. Withhold help and results until the block ends. If the player scores six out of six, choose a harder task. Otherwise try the rook lesson.
3. **Day 3.** Offer three minutes with a different example, one reason and one retry. Keep that example out of both sets.
4. **Day 10.** Present the reserved set under the same conditions. Only then repeat the lesson boards. Record mates recognized out of three and escapes played out of three for each fresh set. List omissions, repeats and hints separately. Record minutes, skipped sessions and willingness to return. A missed follow-up leaves the result unknown.

This measures recognition when prompted. To check uncued play, inspect completed games for *every* available rook mate in one and report mates played out of chances. Zero chances leaves the question open. Six items cannot isolate a teaching effect from outside play or item difficulty. The [delayed test](../delayed/CHAPTER.md), [checks for shortcuts](../transfer/README.md) and [historical comparison](../retention/README.md) show why the distinction matters.

## Check the examples and sources

Run `python3 -B check.py` with Python 3.12 and `chess==1.11.2`. The script also checks that enough distinct boards exist for both blocks, then checks the probability example in the [model notes](models.md). The [source list](sources.tsv) records the versions consulted, with SHA-256 digests for local comparison. It contains no copies of the articles. The two novice studies use printed pages from Anique de Bruin’s 2006 dissertation, *Fostering expert learning strategies in novices*. The journal links identify the corresponding publications.
