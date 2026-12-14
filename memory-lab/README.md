# What a chess coach should remember

**Keep a private record of decisions and a short, revisable account of what the player wants to work on.** The software can reconstruct exact moves, count both successes and misses, and retrieve a grounded example when it matters. The player has the last word about what they thought and how they want to learn.

Start with [a playable example](case.pgn). After a knight fork, an apparent recapture gets the knight back but leaves the queen gone. A player who missed the check and one who miscounted the exchange need different questions. The game by itself does not say which one to ask.

| Product question | Practical answer | Evidence |
|---|---|---|
| What belongs in the vault? | Source games, attempts, eligible opportunities, evaluations with versions, optional player reports and current agreements. Recompute the lesson view when needed. | [Design and case study](design.md) |
| Can the coach anticipate the player? | In June 2015, 6.8% of the tested positions matched a May game. Counting those moves added 443 correct first guesses. Adjusting all previously unseen boards added 269. | [Opening rehearsal](rehearsal.md) |
| Should it choose exercises by the predicted personal move? | Across 3,600 slots, personalization found nine additional errors originally and 16 fewer after an importer repair. Both intervals include zero. Keep this signal secondary. | [Deployed Maia-3 trial](maia.md) |
| Can a search identify a past mistake? | A shared motif can suggest a comparison. Start with a public classifier and a private index. Verify the continuations and ask the learner what they saw. | [Historical forecasts, retrieval and correction tests](evidence.md) |
| How should the next lesson begin? | Respect a stated preference. If both orders are acceptable, an optional randomized comparison can guide a brief trial of one order. | [Four-visit teaching comparison](teaching-order.md) |
| How can these findings be checked? | Re-run the small cases locally or reproduce the two public-archive studies in separate private folders. | [Methods, sources and code](reproduce.md) |

The forecast counts come from three checkpoints in historical games. The teaching-order example is a proposed experiment with exact scenario arithmetic. No learner improvement was measured.

For an offline consistency check, run `python3 -B bench/audit.py` in this directory.
