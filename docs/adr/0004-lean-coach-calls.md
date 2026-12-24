# Lean Coach calls with progressive disclosure

Every Coach call starts fresh with a compact brief: the position, the Engine's facts and a short summary of the conversation so far. It is never one long, growing Claude conversation. The Player Profile is structured data, and the Coach reads only the parts the task needs. A subscription's limits are measured in tokens, so in a long conversation every new turn would cost more than the last.

## Consequences

- Reviews cover the key moments of a game, not every move: at most five, the Player's costliest Mistakes and Blunders. (Until December 2026 Inaccuracies filled the list up. Of 40 of them in 34 real games, 29 had nothing to say.)
- The app records Player Profile facts itself at no Claude cost: finished Lessons, Puzzles, and what the Engine saw in each game. Nothing the Coach concludes about the Player is kept (ADR 0020).
- Claude is used for what the Engine can't provide: the qualitative "why". Expensive live features, such as Live Coaching, can always be switched off.
