# Your move or theirs?

**Open on one position.** Let the player move, tap **Show me**, or leave. If they asked a direct question, answer that first. No questionnaire. No second lesson in the same opening.

## A 45-second review

A sample game began **1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 4.Qh3**. White missed a mate. The coach can teach Black something important even though the opponent let the mistake go.

- **First five seconds.** Return to the board before 3…Nf6, from Black’s seat. “Black to move. What would you play?”
- **Until about 27 seconds.** Accept a move or **Show me**. No arrows or title giving away the idea. The player can leave at any time.
- **Keep 18 seconds for the answer.** “After …Nf6, Bxf7+ allows …Ke7. Qxf7 is mate. The bishop protects f7 and the queen covers e7. One defense is …g6, blocking the queen’s path.”

The player can ask to play the other side instead. Start after …Nf6 and ask “What would you play for White?” Show the same correction. If the player wants both turns today, budget 75 seconds and hold feedback until the second answer. These are design allowances, not observed durations. Running out of time pauses the exercise without revealing the answer.

## What to open today

1. Honor today’s request, the time available and any standing preferences. Use a verified position from a finished game or a vetted exercise. A repeated board needs an explicit request. If there is no fit, pass.
2. Honor one agreed check on a different board if it fits. Otherwise start in the latest eligible personal game. Prefer a consequential decision, then an affordable turn. Use an exercise if no personal board fits.
3. If the last move a player found needed a hint, let that idea break a tie on a later day. Require the same game, significance and time allowance. After two recent misses on distinct boards, a player who welcomes side changes can try the opponent’s reply. Keep the original turn available.

The desktop prepares legal lines, alternative answers and a short explanation. Stockfish can verify candidate consequences. Maia can suggest a plausible reply at the relevant rating. Neither reveals what the player thought. An optional language model can shorten the verified comparison. The phone can run the interaction from cached facts alone. This prototype starts with prepared cards.

## What the coach can learn

Someone who first plays **…g6** and then **Bxf7+** found a defense and did not show the immediate mate. Someone who first plays **Qxf7#** and then **…Bc5** generated the counter and still allowed it on the rewind. In the first case offer “Play their reply next time?” In the second, offer “Give you the threat first next time?” Save only an accepted request. On a different board two days later, one route asks for White’s reply to **…Ra2**. The other begins “After **…Ra2**, **Re8** would be mate. Find a defense for Black.” That second answer counts as assisted practice.

These observations concern practice now. Replaying the original line, seeing the answer earlier or being told the topic blocks the automatic offer. A split result cannot establish what the player knew during the game.

**The coach itself can reverse the apparent weakness.** On a constructed board, two different bad moves each leave 26 legal replies. One permits one mate, the other six. Under uniform legal choices, switching between those moves reverses which role looks stronger. [Exact checks and controls](METHODS.md) explain why the result earns an invitation, never a skill label.

## What an independent reviewer chose

A separate model reviewer wrote 50 synthetic cases and their scoring rules before seeing the policies. With identities hidden, the first adaptive rule matched 43 choices and the simple rule 42. **They gave the exact same answer 49 times.** The entire lead came from one decision after three misses on different rook boards. The reviewer preferred a 14-second explanation to a 43-second attempt. Allow both and the lead disappears. The stricter revision subsequently matched the simple rule on all 50. [Read the independent challenge](../one-judge/FINDINGS.md).

The reviewer also identified a disagreement worth exposing to the player. If someone usually wants to try but asks about a specific move with only 30 seconds available, all three rules pass when a turn needs 43 seconds. I would offer “Show the 14-second line?” and keep the answer hidden until requested. That improvement remains untested.

## Which version to try

I would pilot the simple recent-game rule with the player's explicit choices. The first adaptive version sometimes took an extra 38 seconds or replaced a voluntary turn with a demonstration. The revised version only breaks ties without extra time and allows opt-in changes of side. Neither has demonstrated a learning advantage.

Run `python3 examples.py` to see both routes, `python3 -m unittest` for the checks and `python3 audit.py` for the policy comparison. These need only Python 3.12. The separate chess audit needs `chess==1.11.2`. See [request format](SCHEMA.md) and [methods](METHODS.md).
