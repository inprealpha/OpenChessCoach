# What would you ask the player?

A position can pose several different questions. Start with the one the player raises, establish what the board proves and save a different position for an unaided attempt. These chapters explore how to do that. The game studies describe recorded choices. The simulations describe the consequences of their assumptions. No study here measures a human learning effect.

| Try this | What can be checked |
|---|---|
| [Can the king take it?](../legal-lesson-lab/README.md) | Play six paired lessons and four follow-ups. In the February screen, reusing six January lessons covered 35 of 58 playable cases. Adding newly generated comparisons covered 41. |
| [Was the king forced to capture?](../personal-protocol/README.md) | Compare 16 real positions and check a model’s choice of question against a key. Two runs used the same 18 authored questions. |
| [How can a move be Good and still lose?](../agent-trial/README.md) | Check all three legal defenses to a knight check, then return to the earlier decision. Test what happens when the wording of the question changes. |
| [Can we keep the rook capture?](../human-agency/README.md) | Play out the learner’s forecast in a composed position. A legal continuation can omit a stronger defense. |
| [Which recapture allows mate?](../transfer-bank/README.md) | Check 72 historical setups, 144 recaptures and six alternatives. The controls include positions where both choices permit mate or neither does. |
| [Would the player choose the same setup?](../testbed/README.md) | Vary the opponent’s opening move. Replay two examples using recorded probabilities and a separate engine screen. |
| [Should a hint arrive sooner?](../observe-only/README.md) | Enumerate the tradeoffs between prompt count, excessive help and what can be inferred from a delayed test. |
| [How much evidence supports a personal choice of aid?](../fair-tutor/README.md) | Compare two acceptable tools under randomized offers. Regenerate ten simulated scenarios, including selective return and delayed benefit. |

## One local check

Start in this folder with Python 3.12 and Node 24. Install two Python packages in a fresh virtual environment. The check uses no external games, engine, language model or service.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install chess==1.11.2 numpy==2.3.5
python3 -B check.py
```

For the longer replay use `python3 -B check.py --simulation`. This also replays the seeded 16,384 synthetic players per scenario and compares the stress and reversal tables with the published files. Generated files stay in a temporary directory.

The [runner](check.py) runs 70 unit tests across the legal lesson lab, rook lesson and tutor. It also checks the questionnaire, the two frozen keyword rules, the recapture bank including 600 deliberately corrupted records, the cue comparison and the PGN lines.

The [independent board checks](boards.py) use Python to reconstruct the 16 exercise boards, four worksheet questions, 12 knight cases and the example that steps back a move. Those two studies originally used chessops. The same check rebuilds six opening boards, compares their 182 legal moves and replays 284 plies across 49 stored engine lines. It also confirms that [four move orders](../testbed/TRANSPOSE.md) produce exactly the same position and checks the nine additional engine lines. Run `python3 -B boards.py` for just these checks.

The [puzzle replay](puzzles.py) takes the 959 puzzle positions already in the [public puzzle subset](../coach-studio/puzzles.json). It independently recovers the 1,221 proposed captures from 2,232 solution positions, identifies the 12 knight cases and replays every defense to the 233 two-move mating finishes. Of 49 positions with multiple defenses, 33 allowed the same finish throughout. Run `python3 -B puzzles.py` to check those results separately.

The [decision tree check](patterns.py) uses exact fractions to recalculate 36 results for six invented answer patterns. It scores the 12 saved trees and checks the best attainable accuracy and expected question count for each. It also enumerates all 220 ways to select three of the 12 boards. The assumed response patterns and error rates determine how well these rules work. Run `python3 -B patterns.py` with the Python standard library alone.

## What takes external inputs?

- [The original recapture check](../transfer-bank/README.md#origin-of-the-positions) matched two public sources. The released version starts one capture before each decision. A separate [Stockfish replay](../transfer-bank/perft.py) enumerates all 5,326 replies across the bank. The [four-question experiment](../personal-protocol/REPRODUCE.md) uses a separate application checkout to compare its full legal move lists with Stockfish and recover the played continuations from the January archive.
- The [lesson lab](../legal-lesson-lab/REPRODUCE.md) has a separate ten-example Stockfish validation and a larger historical rebuild. The [opening forecast replay](../testbed/REPLAY.md) uses a separately obtained Maia-3 model and public archives. Its full engine audit requires Stockfish.
- The [legality study](../agent-trial/README.md#reproduce) recreates its complete puzzle scan, question menu and engine replies from the application checkout. The rook lesson includes optional timing commands. Local timings will vary.

Check [source overlap and privacy](../PROVENANCE.md) before combining counts. Keep downloaded archives, local mappings, notebooks, generated records and application checkouts outside the shared evidence. Public positions can be matched to their original games.
