# The Coach's instructions fit on a page

By December 2026 every Coach call carried 2,300 to 3,300 words of instructions. Each rule had come from a measured fault, but nothing was ever taken out, and a Hint was told how to write a Review's overview. The owner asked for prompts "in simple language so a human can read it", with nothing complicated unless there is strong evidence for it.

So we decided:

1. **One short page for every call**, then one paragraph for the job. A rule about a part of the brief is sent only when the brief has that part. That makes 300 to 500 words a call.
2. **A rule stays only when answers get worse without it.** A test holds the length (`packages/backend/test/prompts.test.ts`). Whoever wants more room shows with real answers that it helps.
3. **Ask the Coach to copy, not to judge.** Asked whether a wish is meant to last, Haiku got 27 and 21 of 40 right in two runs. Asked to copy the wish, and any words that limit it to now, it got 37 of 40, and code decides.
4. **The Coach no longer lists the moves it names.** Nothing used the list except the overview, which finds the moves in the text.

## What we measured

The marks were written down first. The last comparison used 110 fresh mistakes from Lichess games (August 2026), 50 as Review moments and 60 with a typed question, on the app's own path. Opus 5.6 at low effort, with Stockfish's facts, flagged faults. We read each "false" flag without knowing which version it came from.

| In 110 answers | Haiku before | after | Opus 5.6, low, before | after |
| --- | --- | --- | --- | --- |
| Really false, read by hand | 16 | 18 | 10 | 6 |
| Reason missing, or the question not answered | 57 | 53 | 26 | 27 |
| Words, Review moment and typed question (median) | 36, 57 | 30, 37 | 39, 76 | 38, 48 |
| Price of a Review moment | $0.0015 | $0.0013 | $0.040 | $0.031 |

On Haiku only:

- **Moves kept back while the Player may still find them.** In 545 Lesson and Live Coaching answers, 4 gave one away, against 10 before. In Hints it was 1 of 30, against 7. After the Lesson's own move, the Coach named the Lesson's next answer in 22 of 90 comments until one line was added, then in 11, as before.
- **Wishes.** 39 of 40 lasting ones were noticed, against 34 before, and 2 of 60 ordinary messages were taken for one.
- **Long conversations.** In 160 later answers of conversations with five questions, 35 missed the point, against 32 before, and 47 had a false claim, against 43 (the checker's count). They are a quarter shorter. A follow-up gets its own paragraph in place of the usual one. With both, more answers repeated themselves.

## What a bare version showed

We also tried only the role, "every fact comes from the brief" and a sentence for the job. On the 110 questions we wrote on, 15 to 18 of its answers were really false, against 10 of the simple version's, mostly "hanging", "undefended" and "wins". It recited percentages in 12 answers nobody had asked for them in. So the four lines on what is true and the line on numbers stay. Most other rules changed nothing we could see: the list of words never to say, the rules for each field of the brief, and saying the same thing twice.

## Added since: whose turn it is

The brief starts before the last move. When that was the opponent's, "What should I do here?" is about the position after it, and nothing said so. In 60 quiet positions from games of players rated 1000 to 1600, Haiku answered about the player's own turn in 4. With one sentence that says whose turn it is, in all 60. Answers that were sound, true and led to a plan strong players follow went from 1 to 41 on Haiku and from 47 to 52 on Opus 5.6 at low effort. Questions about the opponent's move were still answered about that move. Code writes the sentence, and only after a move that wasn't the Player's.

## What to doubt

The reader of the flags was an AI, and the questions were typed by simulated Players. Codex, Pi and OpenCode get the same instructions and weren't tried. Differences of two or three answers in 110 can be chance.
