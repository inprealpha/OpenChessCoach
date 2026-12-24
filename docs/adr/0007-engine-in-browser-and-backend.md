# The Engine runs in the browser for play, and on the backend for everything the Coach touches

This partly supersedes ADR 0003. Stockfish runs in two places, with the same WebAssembly build in both:

- **In the browser (a Web Worker)**: the board, Engine Games and board analysis. Play stays instant with no network wait, and it keeps working when the desktop is off or out of reach.
- **On the backend (Node)**: every job that involves the Coach, namely grading a whole game for a Review, the Engine facts in each Coach brief and Lesson turns. (Hints were on this list until the app gave them itself, ADR 0009.) These jobs need the desktop anyway because the Coach runs there.

Grading a whole game on a phone's single-threaded Engine is slow, while the desktop does it quickly with several Engines. When the backend computes the Engine facts itself, the Coach move guard (ADR 0002) checks Coach moves against facts the backend produced, not facts a client sent. A future client, such as a GNOME app, also gets Engine analysis from the backend without bringing its own Engine.

## Consequences

- One Engine interface has three implementations: the browser Worker, the backend's pool of Engines for real use, and the backend's single fixed-depth Engine for tests and verify mode.
- A Coach request carries only the position and the moves played. It no longer carries Engine findings, and the backend ignores any that a client sends.
- When the desktop can't be reached, the board, Engine Games and board analysis still work in the browser, and the Coach's features are greyed out. Engine Games played meanwhile are held on the phone and sent to the desktop when it can be reached again. The desktop's SQLite file is the single source of truth.
- Move Grades shown during an Engine Game come from the browser Engine, and from the desktop's while the browser is still downloading its own (2026-12-23), so a first move on a slow connection isn't held up. A Review regrades the whole game on the backend, so the two can differ slightly. The Review's grades are the record that counts.
- Over the default same-Wi-Fi connection the page isn't cross-origin isolated, so the browser Engine runs single-threaded there. The backend's Engines are as fast on any connection.

## Several single-threaded Engines on the desktop (2026-12-23)

The desktop used one Engine with several threads. Sometimes its threads stalled: single positions took half a minute or longer. Now it runs single-threaded Engines side by side, each in a process of its own (`packages/backend/src/engine/pool.ts`), one per core, at most five. A game is graded several positions at a time. A position gets the same evaluation every time, whatever was searched before.

One thread searches less in the same time, so the desktop's depth went from 14 to 16, which takes about as long. A browser stays at 14. On 68 real games (494 Mistakes and Blunders by a depth-20 search):

| | Missed | Called one wrongly |
| --- | --- | --- |
| Before: three threads, depth 14 | 87 | 45 |
| Now: one thread, depth 16 | 82 | 48 |

On the 52 games also graded with one thread at depth 15, that missed 83 where three threads missed 66, so 15 is too shallow. A change to the depth is measured the same way first.

- What the Player waits for (a try, a Coach question) goes first, then the Review they asked for, then the games the desktop looks through by itself. Those always leave one Engine free, and a Review may use them all.
- Each Engine takes about 200 MB. They start with the work and end after five minutes without any.

## Nothing waits for one position, and the Review is ready at the end (2026-12-24)

- **A search ends at its depth or after three million positions, whichever comes first.** That is one to three seconds. In some games that were already won, one position cost ten to a hundred times the usual search: up to 53 seconds with several threads and 16 on the desktop. The opponent's move waited for it, and so did a whole Review. Of 748 positions from games of players around 1200, 43 go over the limit in a browser with several threads and 9 on the desktop. The search gets to depth 12 or more there. The desktop's grades were all the same with the limit. In the browser 3 of 39 moves changed between a Mistake and no Mistake, as often as when the same search without the limit is run twice (2 of 26).
- **The desktop looks at each move of an Engine Game while it is played**, after everything anybody waits for. It takes no grade from the browser, so without this it searched the whole game again once the Review was asked for: 10 to 13 seconds in four games, and under 2 with it in thirteen. The newest three games of the Player's own are graded ahead in the same way. Nothing is saved from this: a Review exists only once somebody asks for it. An older imported game still takes its 10 to 20 seconds, with its own mistakes to try meanwhile (ADR 0017).
