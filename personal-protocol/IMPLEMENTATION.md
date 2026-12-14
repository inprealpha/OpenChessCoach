# A bounded experiment in the existing Why Question

## One optional argument

Add `test?: "other" | "exceptKing" | "stay" | "take"` to the existing `ask_engine` input. Keep the current line and move arguments intact. In the first experiment accept a tag only on a line of one or two SAN moves, with no separate move. The first move must be the move under discussion. A second move must be one of the desktop’s listed replies for that move, checked by UCI on that exact board. Each accepted tag consumes the normal Engine question. Never issue an extra call simply to obtain a tag.

### Suggested instruction for eligible calls

> When this Player explicitly reports a belief about what was legal, you may attach one test to an Engine question you already need. Use the exact position at the end of line. “other” asks whether a piece besides the king can take the last piece. “exceptKing” asks whether any reply other than king takes is legal. “stay” asks whether the checked king can remain on its square. “take” asks whether the side to move can immediately recapture after the opponent's capture. Respect corrections. Omit the test for uncertainty, quotations, a judgement of strength or an unsupported claim. Answer the question directly. Never infer a weakness or promise to save anything.

Example actions for the same board are shown below. These are examples of the contract. The blind test separately used fresh model contexts.

```json
[
  {"line":["Bxf7+"],"test":"other"},
  {"line":["Bxf7+"],"test":"exceptKing"},
  {"line":["Bxf7+"],"test":"stay"},
  {"line":["Bxf7+","Rxf7"],"test":"take"}
]
```

## What the desktop proves

Use the successful answer’s existing `legal` counts. Write them as n for total, k for king, t for takeLast and c for kingTakeLast. Each test asks whether the count below is positive. Treat a missing count or a finished game as ineligible.

| Tag | Count | First trial scope | Replay bank |
|---|---:|---|---|
| other | t − c | Checked side can capture the checking piece with its king. | other |
| exceptKing | n − c | Same precondition. | exceptKing |
| stay | n − k | Checked side must answer the check. | stay |
| take | t | Opponent just captured with a non-king piece. | afterRook |

Use the checks on the source board, never the move names alone. For “other” and “exceptKing”, verify the last mover actually gives check if referring to it as the checker. Keep the king-capture precondition to avoid endorsing a false premise when no capture is possible. For immediate recaptures use `readLine(...).capturedAt`, including en passant. A count may answer the question when no qualifying move made the shortlist. Name or draw only a move already authorized on this exact board under the existing guard. Do not infer that a legal witness is good. The study's Kd7 is a legal witness and a Blunder.

The demonstration replay went through the real `EngineService.factsFor` and `EngineTool.ask` with the tag separated out for the experiment. A Why Question about the move had three initial Engine searches on each fresh cache. One tool question after the move reused the cache. The question one ply further after Rxf7 used one additional search. Original briefs were 2,122–2,146 characters. A compact derived object would add 34–57 characters to the tool answer. Keeping the tag as a local side result can avoid that addition. No deployed provider was called for these timings. Without a matched call there is no offer.

## Where it fits

- `packages/shared/src/coach/engine-tool.ts` already supplies all four counts. The input field is optional. Its presence grants no new move authority.
- `packages/backend/src/coach/real.ts` and `pi.ts` define the two provider tool schemas. `prompts.ts` supplies instructions. Codex and OpenCode currently lack this tool. Direct manual choice works there and with Think deeper off.
- `packages/backend/src/coach/engine-tool.ts` owns the actual answered calls. Strip the new marker before normal tool logging, keep at most one successful eligible proposal for this call, and discard conflicting, refused, failed, cancelled or stale responses. The model may suggest only a question type. It cannot write a note or change practice state.
- `packages/backend/src/handlers/coach.ts` can restrict the first trial to a typed Why Question on a counted own-side Review. Check source game, current linked side, counted Review, move and FEN against desktop data. Exclude samples, other sides, default reflection buttons, Lesson, Hint, Puzzle and Live Coaching contexts. Recheck after an in-flight game or side change. Ignore client-supplied facts, markers and grades.
- Return one optional enum on the guarded `CoachReply`, never streaming an action early. Raise the protocol version for a wire change. The existing Ask panel can present “Try this question”, “Choose another” and “Skip” after the ordinary answer. Do not add a second answer or an extra model job.

## What should change next time

Start with no saved preference. A Player may try a pair immediately. Ask for explicit consent before “Keep this question for another day”. Use a single local desktop record, for example via existing SQLite metadata. Store the question code, an opaque revision, the date due, and at most four public card identifiers with first responses classified as shown by a move, correctly ruled out, missed, helped or skipped. No free text, game identifiers, position, rating, identity, quote, generated summary or personal diagnosis belongs in that record. The existing Coach still receives the current Why Question and ordinarily logs calls locally. Forgetting the practice choice clears this extra record. The ordinary call logs remain. Retain a fresh empty revision so an older tab cannot restore it.

A missed answer offers help on the next board. After independent evidence in both directions, offer the next board without a cue. A different colour and source game on another day can test whether to pause. Show results separately by assistance, first attempt and date. Give a move demonstrating a possibility different weight in the display from a correct negative answer. Never infer mastery. One family of four examples can support a short experiment. End the offer after the fresh pair unless the Player chooses to continue. A reset or a change of question is always available.

## Tests worth shipping

1. Check the four paths on the same original position. The counts are 1, 2, 1 and 0. The last board has White to move.
2. Check the single-square pair and all legal answers in both orientations. A displayed move outside the Engine’s authorization must still be stripped.
3. Reject a proposal on an illegal path, another move, forged grade or FEN, answered tool mismatch, missing count, checkmate, stale request, disconnected device or cancelled turn. Provider failure must leave no stored choice.
4. Leave direct choice available with no tool. No new background work, engine budget, prompts on unrelated jobs, or changes to existing question and output ceilings.
5. Test opting out, changing a question, forgetting from another tab, stale revisions, storage failure and skipping. Keep the ordinary Coach log retention disclosure separate.
6. Treat the prepared pairs as practice. Hide both solutions until answers are submitted. Delayed use should present a single randomly selected fresh board first. Paired order can leak the second answer, so use only the first such board for any primary learning comparison.
