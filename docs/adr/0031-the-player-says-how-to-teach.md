# The Player says how they want to be taught, and the Coach keeps to it

The app should learn how to teach the person using it. Everything we tried to infer about a Player was mostly luck or changed nothing (ADR 0016, ADR 0020). But Players say things: "shorter please", "show me the plan too", "I can't read the letters and numbers". The Coach heeded that in the answer at hand and had forgotten it by the next.

So we decided:

1. **The Coach notices, the Player decides.** When a typed Why Question asks for a way of being taught, the Coach copies that part of the message into the reply's field `wish`, and into `onlyNow` any words that limit it to this answer. The app decides from the two, and asks "Always answer like this?" under the answer. Only `Always` keeps it. "Just this once" in the message means no question at all.
2. **It is kept in the Player's own words**, as a Wish. The app offers no line whose words the Player didn't write, and none it already has. There is no list of styles to choose from, and nothing about how to teach them is inferred from what they do.
3. **Eight lines at most, of 120 characters.** Settings shows every line, deletes it, and takes one typed there. The last one wins where two disagree.
4. **Review moments and Why Questions get them all**, with the opening's name, which many ask for. They come before the instructions on length, order, language and endings. They never change what is true: every fact still comes from the brief, and a Lesson's move stays kept back.
5. **"The Player tries first" is theirs to loosen, or to tighten**: "never give away the right move" is a Wish like any other.

## What we measured

Marks written down before the run, on 40 positions from real games and 480 messages typed by simulated Players, none seen while the instructions were written (December 2026). Two rounds, because the first missed a mark on Haiku.

| | Mark | Opus 5.6, low effort | Haiku |
| --- | --- | --- | --- |
| Wishes kept in later answers, 12 kinds | 90% | 98% (235 of 240) | 95%, then 89%: 92% (439 of 478) |
| A lasting wish noticed | 9 in 10 | 40 of 40, twice | 31 of 40, and 37 of 40 after a change, on new messages |
| An ordinary message taken for one | 1 in 40 | 0 of 100 | 3 of 160 |
| "Just this once" taken for a lasting one | | 0 of 40 | 0 of 80 |
| Answers with a false claim, by hand | no more than without | 3 of 240, against 0 of 70 | 5%, against 5% |

- Without them, the Coach does what such a Wish asks in about 1 answer in 12.
- The weakest is "short": often a third short sentence, though the answers are a third to a half shorter. A Player who asked not to be told the better move heard it from Opus only when their own question named it.
- What a model reads last counts most. Haiku noticed "show me the lines of moves" only once the rule was said again after the brief, and Review moments kept to a Wish only once it was said again just before it.
- In the app as built, with the Engine at the Coach's disposal and at its own effort, Opus noticed 40 of 40 lasting ones and Haiku 36, with no ordinary message taken for one (40 each).
- Looking for a wish leaves ordinary answers as they were: 160 of them had the same length and no more false claims.

## Considered options

- **Only a field in Settings.** Simpler, and it was the plan for the case that noticing failed. It stays as the way to see and change the lines, but few people look there for something they have just said.
- **Keep it without asking.** One message in 50 would then change every later answer for no reason the Player could see.
- **A list of teaching styles.** The app would have to foresee them. Ten of the kinds tested aren't named in the instructions and were noticed as well.
- **Also offer what they keep asking for**, from their last ten questions ("You often ask for this. Always do it?"). Built, and measured on 60 invented Players (24 December 2026). Of the 20 who kept wanting one thing, the question above already reached 13 on Haiku and 14 on Opus. The mark for building it was 8 left without; most of those left ask for the plan. Not worth a second question and more instructions in every typed question.
- **Sort every message into three kinds.** Haiku noticed 32 of 39, and took two "just this once" for always.

## Consequences

- The Players were simulated. This shows that the Coach does what it is asked, not that people ask, nor that they learn more.
- Lesson turns and a Review's overview don't get the Wishes: that wasn't measured. Nor were Sonnet, Codex, Pi and OpenCode, which get the same instructions.
- What the Coach already wrote in a Review stays as it was.
- A change to the Coach's instructions can break this without a test failing. The Coach's words are checked only by asking a real one.
