# What would change your mind?

**Start one move before the player's decision. Let them play the opponent.** Give them the move they played in their own game. Ask what the opponent could have done to make that move a mistake, then ask them to demonstrate the punishment. Switch sides again and let the player try a different move.

A player can leave after one short line with something specific to check next game. Clearly label the hypothetical branch. In most examples, the player made a good decision in the actual game.

## A first session

Take a player who castled after Black played …d6. Show the board before Black's move.

> Your idea is to castle. Black moves first. Find a move that leaves castling legal but makes it a mistake.

1. The player plays **…d5** for Black. The app plays White's proposed **O-O**.
2. The player shows **…dxc4**. Black has taken the bishop on c4. White cannot recapture on that square.
3. Rewind to **…d5**. As White, the player can move the bishop with **Bd3**, for example.
4. Show the actual **…d6 O-O**. From d6 the pawn attacks c5. From d5 it attacks c4. The extra step is the whole lesson.

The next-game question is *What could they take somewhere else if I make the move I’m planning?*

If the player stalls, offer the two possible last moves as a hint. Reveal one concrete consequence and one playable alternative. Stop there. On a later visit, present a different game with the same broad decision, without the paired hint or any indication of whether the proposed move is safe.

## Two cases worth keeping

**The bishop changes diagonals.** The game continued **25.Bg4 Rc8+ 26.Kb3**. White missed the chance to take the rook. Moving the bishop just one square farther reverses both decisions. The notation R8e4 means moving the rook on e8 to e4.

| White’s last move | Black can play | Why the other idea fails |
|---|---|---|
| 25.Bg4, as played | 25…R8e4 | 25…Rc8+ 26.Bxc8. The bishop sees c8 through f5, e6 and d7. |
| 25.Bf3, a legal alternative | 25…Rc8+ | 25…R8e4 26.Bxe4. Even recapturing trades a rook for a bishop. |

The proposed check is excellent on one board and costly on the other. Let the learner make both captures. Other sound repairs deserve credit, including moving the other rook to e4 in the first line.

**Two different moves threaten the same bishop.** Black’s …a6 worked after 7.h3. Both **7.Na4 a6 8.Nxc5** and **7.Be3 a6 8.Bxc5** take the bishop on c5. The second line came from testing an independent move policy against the exercise. A single-answer grader would mark it wrong. Both lines survived a deeper check. The three examples and initial positions are in [examples.json](examples.json).

## What the offline test established

The data contained 16 development players and 32 separate evaluation players, each with 12 chronologically ordered public Lichess games. The evaluation unit below is a game unless stated otherwise. A first-pass screen used 6,000 Stockfish 17.1 nodes per position. The higher-budget check cleared search history between roots, used one thread and searched 50,000 nodes per root. It retained at most one ordinary example per game.

The initial test checked the quality of the invented opponent move alone. Review uncovered a flaw. The recorded opponent move could itself be too costly to offer as an answer. We required **both** opponent choices to be within 135 centipawns of the engine’s best move, using two evaluations of each choice. That removed 33 of the original 255 pairs. The figures below use this stricter follow-up filter. They are descriptive and need replication in a fresh sample.

| Question | Observed result |
|---|---|
| How often did an ordinary pair survive? | 222 of 274 screened pairs, covering 222 of 384 games. A player-level bootstrap gave a 95% interval of 51–64% of games. |
| Can players start and return? | 27 of 32 had a pair in their first three games and another later. Across twelve games the median was seven, with a range of one to eleven. |
| Does each example represent a mistake? | Only 12 of 222 put the game move on the unsafe board. The other 210 illustrate when a playable move could have failed. |
| Can the learner miss something away from the destination? | 125 of 222 involved a capture elsewhere on the board. |
| Can both choices reverse? | In a follow-up check, 41 ordinary games across 18 players retained a two-way reversal at 150,000 nodes per root. In 24 games both wrong moves had an immediate tactical consequence. |
| What does mining the missed correction add? | This exploratory route found 40 correction pairs. Combined with ordinary pairs, the two-way test reached 45 distinct games across 21 players. |

These counts measure supply and engine consistency. Nobody received an intervention. The data cannot establish improvement, retention, average session duration, or rating gain. The lowest strength group supplied 40 ordinary examples from 96 games, compared with 74 of 96 in the highest group. If no pair passes the checks, skip the exercise.

## Why ask for the opponent's move first?

Maia-3 received the full real history through each decision and the corresponding players’ ratings. For a hypothetical branch, only the opponent’s last move changed. The actual and alternative moves ranked in its top five in 197 and 168 of 222 cases, respectively.

| Shortcut on the same 222 ordinary examples | Result |
|---|---|
| Pick the board where the proposed move has higher policy probability | 221 correct |
| Given the dangerous board and the proposed move, guess the punishment | 218 exact matches |
| Generate the first policy move that keeps the plan legal, then its top reply | 53 exact stored lines |
| Allow other lines meeting the same engine test | 72 credited, including 19 additional lines |

The open check searched 150,000 nodes per new position. Of the 19 additional lines, 13 had an immediate material or mating consequence. The rest passed the engine thresholds without that short explanation. The plan was defined by its legal origin and destination. In one additional line, the intended capture became a noncapture because the target had moved. Show the updated notation before asking for the reply. The policy predicts ordinary human moves. It was never trained to follow this challenge, so these figures cannot estimate human difficulty. They do demonstrate that the two-board question offers a strong shortcut, and that exact answer matching discards sound alternatives.

## How to test whether this helps

Randomly assign players to this exercise or a conventional replay of the same decisions with the same time allowance. Keep evaluation positions out of both training sets. At seven days, score first attempts on two different untrained positions from their other games, one with a sound plan and one with a concrete danger. Repeat on new positions later if enough are available.

Give equal weight to **keeping a sound plan** and **rejecting a dangerous plan with a valid reply**. Report both separately, with hint use, time, attrition and missing opportunities. A player who cancels every move cannot earn full credit. Use the same grading rubric in both arms. Track open generation on unfamiliar positions separately so the outcome does not simply reward practice with one input format.

A retrospective supply check grouped examples into captures on the proposed destination, captures elsewhere and mate. After the first available early lesson, 24 of 32 players had a later distinct example in the same family and 18 had two. For the rest, wait for suitable new completed games or record a missing observation.

Actual-game mistakes are a longer-term outcome. Across games four through twelve, a narrow rule identified 821 fresh threats to a non-pawn piece. Only 16 were followed by a large source-engine loss with the threatened capture as the top reply. This was 16 of 298 qualifying losses. Avoid diagnosing a recurring weakness from the number of generated examples or from a short streak without such an error.

## Implementation

Start with the ordinary generator and open answer check in [the implementation note](implementation.md). The optional two-way check can run after the first exercise is ready. The player-facing loop needs a legal board, local engine, and a short factual explanation. Maia was a diagnostic tool for this study. The exercise needs no generative model or live-game assistance.

Source games came from the [public Lichess game collection](https://github.com/gevorgmarg1/chess-game-dataset-lichess). The study used the public-game grade sample with source identifiers removed. Identifiers, game links, handles, and timestamps are omitted from the included examples.

## Check the numbers

Run these commands from this directory. The first requires Python 3.10 or later and the companion [tactical study](../countertest/REPRODUCE.md). The second exercises the illustrative drills with `chess==1.11.2`.

```sh
python3 -B verify_mentor.py ../countertest/study
python3 -B drill.py test
```

See the [evidence guide](implementation.md#inspect-the-study-counts) for the earlier screen, alternate replies, 150,000-node reversals and held-out game counts. The source positions are [public and linkable](../PROVENANCE.md).
