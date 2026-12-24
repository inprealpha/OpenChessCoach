# Which mistake should a Review open on?

Measured 24 December 2026. The marks were written down before looking. Scripts and results are kept outside the repository, with the project's evidence (`second-tries-51`, `cost-against-people`).

## The question

A Review opened on the mistake that the Engine says lost most. But the Engine punishes everything, and people don't. So a mistake counts for what the Engine says, less 0.85 of what the opponent is likely to give back: Maia-3's chance of each likely reply, times what that reply loses. The 0.85 comes from an earlier study on 5,000 other games and wasn't fitted again.

## The result

8,000 Lichess games of July 2025, five minutes or longer, ratings 800 to 1900, with key moments picked as the app picks them. Where the two choices differ and lie at least eight half-moves apart, we compared what the Player had really lost six half-moves later, in winning chances.

| | Mark | Result |
| --- | --- | --- |
| The new choice really cost more | at least 5 in 100 | 5.2 (95% range 3.0 to 7.4), 810 games |
| The Review waits longer, with Maia-3 not loaded yet | at most 1 second | 0.3 to 0.5 seconds for five guesses |

The new choice lost 19.9 in 100, the old one 14.7. The two differ in 17 of 100 games with a key moment. On average Maia-3 is asked 1.5 times a game, because a mistake whose whole loss is smaller than the best so far can't come first.

## Limits

- It passed only just. By rating the difference was 10.9 (800 to 1200), 2.8 (1200 to 1600, not beyond chance) and 4.2 (1600 to 1900).
- The Engine's own lines for the reply were searched at depth 13; the desktop uses 16. Losses came from Lichess's evaluations.
- It says which mistake cost more, not that anybody learns more by seeing it first.
- An earlier try with Inaccuracies among the key moments found 7.9. They are no key moments any more.
