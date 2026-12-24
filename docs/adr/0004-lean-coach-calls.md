# Lean Coach calls with progressive disclosure

Every Coach call starts fresh with a compact brief: the position, the Engine's facts and a short summary of the conversation so far. It is never one long, growing Claude conversation. The Player Profile is structured data, and the Coach reads only the parts the task needs. A subscription's limits are measured in tokens, so in a long conversation every new turn would cost more than the last.

## Consequences

- The summary holds the last four questions, each with the move it was about, and the last answer nearly whole (400 characters). Until December 2026 it held 600 characters that named no move: when the Player looked at another move and came back, the Coach denied its own answers.
- Reviews cover the key moments of a game, not every move: at most five, the Player's costliest Mistakes and Blunders. (Until December 2026 Inaccuracies filled the list up. Of 40 of them in 34 real games, 29 had nothing to say.)
- The app records Player Profile facts itself at no Claude cost: finished Lessons, Puzzles, and what the Engine saw in each game. Nothing the Coach concludes about the Player is kept (ADR 0020).
- Claude is used for what the Engine can't provide: the qualitative "why". Expensive live features, such as Live Coaching, can always be switched off.
- The app makes at most 120 Coach calls in an hour and 400 in a day, and 4 at a time, over all paired devices. A Player who reads every answer stays far below that; a device that asks in a loop doesn't. The app counts them on the desktop, so a restart changes nothing. At the limit the app says when to ask again, and everything that needs no Coach goes on.
