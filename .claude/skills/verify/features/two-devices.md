# Two devices

A phone and a desktop are one Player. What is done on one while it is away from the desktop counts
once, at the time it was done, and the other shows it without a reload.

**Reached from:** the app open on two paired devices.

## Sub-features

- Each device sends how long ago something was done, by its own clock, so a phone that is an hour off
  puts nothing in the wrong order (`madeAt` in `packages/backend/src/clock.ts`).
- The first attempt made at a Puzzle counts, not the first to reach the desktop. A Puzzle done on one
  device isn't new on the other, and one missed there and solved here is no longer missed on either.
- A better move read in a Review kept on the phone isn't asked for as new that day.
- A desktop waking from sleep drops a try whose sender has gone; the device sends it again with its time.
- A menu, list or Player Profile left open reads again within a second or two of a change made on
  another device (event `changed`), and when games kept on this device have been sent.
- An Engine Game in progress stays on its device; only a finished one is shared.

## Drive

`two-devices.spec.ts` shows the way: pair a second browser context, cut its connection with
`routeWebSocket`, act on both, bring it back.

## Proof

- `puzzle_attempts` has every attempt with the time it was made: the earliest at a Puzzle is the one the
  Player Profile counts, the last says whether it is still missed.
- One row in `chance_tries` for each try, in order, and none at the hour the desktop woke.
- Main menu, Games, Puzzles and Player Profile say the same on both devices, neither reloaded.
