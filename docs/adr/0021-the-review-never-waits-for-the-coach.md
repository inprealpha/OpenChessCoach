# The Review never waits for the Coach

A Review took about 110 seconds. The desktop graded the game in about 35 of them. For the rest the Player watched text stream past while the Coach wrote the overview and then four or five key moments, one after another. The Move Grades, the better moves and, since ADR 0016's reasons came to the Review, a checked reason for most mistakes were all there already.

So we decided:

1. **A Review is its grades.** `review.start` grades the game, picks the key moments, saves them and is done. The Review opens then, on the key moment that cost the most: a Player who looks at one mistake should see that one. Since 24 December 2026 that is what it cost against people. Maia-3 says how the opponent would probably answer, and what those answers give back counts for 0.85 of its size (`docs/research/opening-moment.md`). Without Maia-3 it is the Engine's biggest loss, as before. **Next** goes on through the game to the key moments not opened yet, then back to those before. The scoresheet stays in game order. No Coach call can delay it or lose it.
2. **The Coach writes about what the Player opens.** `review.explain` asks for one part: a key moment, or the overview of the whole game. The app asks for the open one and reads one ahead: the key moment **Next** goes to, and after the last one the overview. A part takes 8 to 16 seconds and is usually there before the Player gets to it. A part nobody comes near is never paid for. When the Player tries the game's mistakes first (ADR 0017), nothing is open to follow, so the Coach writes all of it meanwhile, two parts at a time.
3. **Every part stands alone.** Each is saved as soon as it is written, whatever happens to the others. A part being written is joined, never asked for twice, so a second device or a dropped connection costs nothing. A part that fails is asked for again only when the Player says so, or once the Coach is back from a limit.
4. **One explanation at a time.** The checked reason shows at once. The Coach's words take its place when they arrive, together with what the app says about the better move: they give the same reason and more. If the Coach fails or is off, the checked reason stays. (Until December 2026 the words went below it while the Player read. Then one moment gave the reason twice, and the better move's too.)
5. **The prompts, the models and the facts are unchanged**, so an explanation is as good as before.

The overview is no longer a setting.

## Considered options

Two games of 66 and 70 plies, five key moments each, with Haiku on one machine; one run each, so read them as sizes, not decimals:

| | Review opens | The Coach on the first moment | All written | Calls |
| --- | --- | --- | --- | --- |
| One after another (before) | 112 and 97 s | 63 and 46 s | 112 and 97 s | 6, always |
| What is opened, next read ahead | 34 and 24 s | 46 and 38 s | 86 and 94 s | up to 6 |
| Every part at once | 37 s | about 50 s | 62 s | 6, always |

Before, a button could open the grades without the Coach's words once grading was done. A Player who gave each moment only 5 or 10 seconds waited for the Coach once, for 6 and 4 seconds.

- **Every part at once, after grading.** Done sooner, but not where the Player is looking, every Review pays for every part, and a subscription gets six calls together.
- **Stream the text.** On six recorded calls, about 70% of the time was thinking and under a second was writing. Streaming saves almost nothing, and text that the guard then changes would be shown first.
- **One call for the whole Review.** The Player would wait for all of it before the first word, and one failure would lose every part.
- **Skip the Coach where the reasons are checked.** Tested blind on 36 real mistakes with Opus's explanations. Where the app could name both reasons, the Coach was no clearly better (+0.13 of 3, 95% range −0.43 to 0.70). Elsewhere it was (+0.98, 0.60 to 1.31). That is too little to take its words away, and those 15 mistakes are where a rule could start (`packages/web/src/lib/coach-parts.ts`).

## Consequences

- A Player who leaves early leaves a Review with fewer of the Coach's words, offline and in Second chances too. Opening the rest writes them.
- Moments are written side by side, so each may think with the Engine for its own 90 seconds. The three minutes a Review's moments shared (ADR 0010) are gone.
- Clients ask for the words themselves, which is a new protocol version.
