# The Coach investigates with the Engine and Maia-3, within limits the code holds

A Player asks "What if I play Nf3, they answer Nc6 and I go Bb5?" or "What will my opponent most likely play?". The Coach could ask the Engine since ADR 0010, but it decided when, and on Haiku it often answered without looking. It had no way at all to ask what people play, although Maia-3 is on the desktop (ADR 0011). After the settings became simpler (the second amendment of ADR 0010), Haiku could no longer ask anything.

So we decided, for Why Questions on every Coach quality:

1. **The app looks first.** When the question names moves, in notation or in plain words, the app plays them on the desktop's Engine before the Coach is asked, and hands over the answer. That works for every Coach, also for Codex and OpenCode, which can't ask for themselves.
2. **Then the Coach decides how deep to go.** It may ask up to two more questions: a line, a move after it, or a longer search. It is told what is worth asking: for a mistake the brief doesn't explain, the same reply after both moves shows the reason by comparison.
3. **An answer also says what people play there.** `likely` is Maia-3's first choices for the side to move at that player's rating, each graded by the Engine and with its best answer. `taken` counts what each side has won over the line, because the Coach miscounted long trades. Maia-3 says what is likely, never what is good (ADR 0002, ADR 0011).
4. **The limits are in the code, not in the prompt.** One Why Question gets at most 3 looks, 15 seconds of Engine time, 20 seconds in which it may ask, and 45 seconds in all. A Review moment keeps 2 questions, with 60 seconds of Engine time. A repeated question is answered from memory and costs nothing. Two refused questions are forgiven, then the Coach has to answer. Its one tool reads chess positions and nothing else.
5. **What was checked is never lost.** A Coach that runs out of time or turns leaves the Player what the Engine found. The lines it checked stand under the answer, and on the Board and in a Review a tap plays one out.

A Review moment on Haiku still can't ask (ADR 0010): that wasn't measured here.

## What we measured

122 questions no version had seen, about positions from public Lichess games, answered through the app's own code (December 2026). The bars were written down before the run. A Haiku judge that didn't know the version compared every answer with Stockfish 16 at depth 18, counted attackers and Maia-3's shares. We then read by hand, with the version hidden, all 100 claims it called false in the old and new versions. 28 were.

On Haiku:

| | From the brief alone (Thrifty until now) | May ask the Engine (ADR 0010) | Plain code asks two fixed questions | The Coach decides everything | **This decision** |
| --- | --- | --- | --- | --- | --- |
| Fully answered: named lines and likely replies (54) | 4% | 52% | 63% | 56% | **87%** |
| Fully answered: all judged (113) | 21% | 58% | 58% | 61% | **78%** |
| Right about whether a named line works (36) | 39% | 78% | 61% | 89% | **89%** |
| Useful, 0 to 3 | 1.25 | 1.71 | 1.58 | 1.72 | **1.83** |
| Answers with a false claim, by hand | not read | 15 | not read | not read | **6** |

- Against the old tool it answers 33 questions fully that the old one didn't, and 10 the other way (sign test, p < 0.001). "Why is this a mistake?" and "What should my plan be?" got no worse and no clearly better.
- **Neither half does it alone.** Plain code can't read a line told in plain words (11% fully answered). The Coach alone never asked what people play when the Player did (0 of 18).

On Opus 5.6 at medium effort (the 66 questions about named lines, likely replies and "why can't I…?", three judgements each): 47 fully answered before, **62** now (p < 0.001), and 5 answers with a false claim by hand before, **1** now. The gain is all in what the opponent will likely play, 1 to 17 of 18. Opus already looked at the lines a Player named, so there the first look adds nothing: a version without it also answered 62. We kept it on every model, so there is one behaviour. The app itself runs the `opus` alias at the default effort, which wasn't measured, and neither was Sonnet.

What it costs: on a quiet machine a median of 14.4 seconds on Haiku against 14.5 with the old tool, and 12.9 from the brief alone, and none over 19 (14 questions, one at a time). Nobody asked more than 3 questions. On Haiku an answer reads about 17,000 tokens, like the old tool and twice the brief alone; on Opus about 20,000, down from 27,000.

## Considered options

- **Plain code only.** Simpler, with one call to the model and no tool. It lost clearly, as above.
- **More questions.** Allowed eight, Haiku still asked about one and never more than two, and its answers were no better (32 other questions).
- **The limits in the prompt.** A model that ignores them would use the Engine and the owner's Claude limits without end. The tests drive a Coach that does.
- **Leave out Codex and OpenCode.** They get the first look, which needs no tool.

## Consequences

- The judge is a language model and is wrong about half the time when it calls a claim false, so only the claims read by hand count as false. We read them ourselves, once.
- No real Player has used this. The measurements say the answers are righter and more to the point, not that anybody plays better.
- A Why Question adds a few searches on the desktop's one Engine, so other work there waits a little longer.
- Questions about no position, such as how to practise endgames, use no Engine at all.

## Amendment: the app always looks first, and an answer shows as it is written

A Player who asked why waited 8 to 14 seconds in front of nothing (24 December 2026, one question at a time). Only 1 of them went into writing. The rest was the Engine's facts, starting Claude, and above all a round in which the Coach asked the Engine what the app could have looked up itself. Then it often wrote its answer twice, once as text and once in the reply.

So for a Why Question:

1. **The app looks at what the Coach used to ask.** The line the question names, or else where the best reply leads and where the better move leads. A follow-up gets only a named line. The Coach may still look once or twice itself, and now does so in 1 of 40 answers on Opus instead of 29. It is no longer told to ask at least once.
2. **It looks while the Player types** (`coach.prepare`). The Engine remembers its searches, so the question finds them done. The Coach isn't called for it.
3. **The Coach writes its answer once**, in the reply, and thinks at low effort.
4. **Claude's answer shows sentence by sentence.** Before each new sentence the check for leaked instructions runs over all the text so far. A sentence that was shown never changes: if the rest fails, it stays, with a line that says so. A Lesson's answer is checked as a whole, because one word can give the move away, so it shows when it is complete. So do answers from Codex, OpenCode and Pi, whose text can hold tool chatter.

On Opus 5.6, for a move that is graded already, the first sentence stood there after 2.2 seconds (median of 30 other questions): 20 within 3 seconds, 27 within 5. The whole answer took 3.7 seconds, where 12 other questions took 10.3 before. An answer costs 2 to 4 cents, less than before.

The answers didn't get worse. The marks were written before the runs, and every claim a judge called false was read by hand with the version hidden. On Opus 5.6, over 87 typed questions, the accepted main reason was made 36 times of 47 against 38, and 1 answer had a false claim against 3. On Haiku it was 17 against 18, and false claims in 30 of 147 answers against 25. That is within the mark of 2 more in 40, but Haiku may have got a little worse.

- **Keep Claude's program running between questions.** It would save about 0.9 seconds more, for 240 MB of memory and a second way to start a call. Not worth it yet.
- **Medium effort, as before.** On Opus fewer first sentences came within 5 seconds (15 of 20 against 17). On Haiku it made no fewer false claims.
