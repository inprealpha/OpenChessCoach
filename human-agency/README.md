# Can we keep your rook capture?

Ask what the player expected. Test that forecast at the earliest disagreement, then look for a way to preserve their idea. The player's surprise determines which branch deserves attention.

## A four-exchange lesson

The dialogue is simulated. The position is composed. All move claims here were checked locally.

**Player**  I wanted to win the queen with my rook. Was that a bad idea?  
**Coach**  What did you expect after Rxa7?

**Player**  They take back with the bishop and I play Qxa7.  
**Coach**  That line works if they take. Black can skip the recapture and play Re1#. Could we still get your rook to a7 one move later?

**Player**  Take their queen with mine first?  
**Coach**  Let's try it. After Qxa7 Bxa7 Rxa7, suppose Black checks on e1 again. What happens?

**Player**  Still mate, surely.  
**Coach**  This time Kh2 works. The square was empty both times. Bxa7 pulled the bishop off the b8–h2 diagonal. You get your rook capture after all.

The same played move can call for different help. A claim of `Rxa7+` fails on move one. The forecast `Rxa7 Bxa7 Qxa7` is legal but misses a stronger second move. In `Rxa7 Re1 Kh2` the third move is illegal. A clock slip can end the lesson. A direct question can get a direct answer. If the player challenges the repair, test their branch, for example `Qxa7 Re1+ Rxe1`.

## Reproduce

Run from this directory with Python 3.10 or later. The recorded run used Python 3.12.14 and `chess==2.0.0`. Both library versions passed the rules tests and yielded the same engine moves and scores. Their spacing after a Black move number differs. The optional engine measurement uses Node 24 and Stockfish Lite from the npm package `stockfish@18.0.8`.

```sh
python3 -m pip install chess==1.11.2
python3 -B coach.py demo
python3 -B coach.py play
python3 -B coach.py line 'Rxa7 Re1 Kh2'
python3 -B coach.py review --scan --book ./local.json --session first
python3 -B -m unittest -v
python3 -B sweep.py
python3 -B measure.py
# Optional engine benchmark in a disposable copy
npm install --no-save --no-package-lock stockfish@18.0.8
python3 -B measure.py --searches 20 --engine node node_modules/stockfish/bin/stockfish-18-lite-single.js
```

Use space-separated SAN without move numbers. In `play`, start with a full line or choose `direct`, `clock`, or `stop`. In `review`, omit `--book` for an ephemeral attempt. With a notebook, revisit using another session label. It stores a hashed visit label, exercise family, outcome and optional scan result locally. It omits raw answers, games and chat. The label distinguishes visits by convention. It does not prove time elapsed. Remove the local file to forget the records.

## What was measured

- [measured.json](measured.json) records 250 local runs checking the failed escape and searching for a move order. Median 0.855 ms, p95 2.930 ms. Stockfish 18 Lite WASM started once in 1.792 s. At a 10,000-node target, 1 thread and 16 MB hash, the 20 fresh-game root searches had median 58.402 ms and p95 109.623 ms. These are single-machine observations. No language-model, network or user latency was measured.
- Every root search returned `2.Qxa7 Bxa7 3.Rxa7 Rb8 4.Ra1`. At 100,000 nodes the engine chose `3...Rd8`. **The instructive check appears in neither principal variation.** Replaying the player's feared check on the repaired line explains the change. Black has 25 legal replies to Qxa7. Bxa7 is conditional.
- [sweep.json](sweep.json) records all 471 structurally valid one-piece additions. In 260 variants the initial mate and the full teaching line both survived. In 12 of those, Qxa7 itself allowed mate. The program caught all 12. Add a white knight on b1 to see why. The knight blocks Rxe1. These are synthetic stress cases, with no inference about game frequencies.
- The 19 tests include stale boards, false check claims, another attacker, interposition, correction, replay and hint leakage. The chess library supplies legal facts. The teaching script, Maia-style weights and learner replies in the demo are fixtures. No model quality, retention or improvement has been established.

## Production handoff

1. **Let the player set the question.** Use their move, prediction or stated goal. When ambiguous, ask one question whose answer changes the intervention. A request for a quick answer takes priority. For “I meant to play Qxa7”, verify the intended order and retire the earlier guess.
2. **Let the model propose tests.** Give it the current board revision, the player's exact claim, and at most one relevant private example and counterexample. It can propose arbitrary lines, ask what changed at a square, challenge an engine line, or suggest a different move order. Keep a model-suggested hypothesis separate from anything the player actually said. Reject stale actions.
3. **Verify before teaching.** Check each move, suffix and decisive alternative. The demonstrator searches only for immediate mates and same-square exchange orders. In production, evaluate relevant deviations at each opponent choice with a warm engine. Use Maia to rank plausible replies. A likely response cannot certify a line or reveal someone's motives. Say “if” for a branch and reserve “forced” for proof. Keep numerical evaluations attached to search settings.
4. **Keep the conversation fast.** Cache board facts and branch evidence by position, history, engine build and budget. Run exact checks first. Precompute engine candidates and human-like replies while the player thinks. Answer with verified facts on a timeout. Cancel superseded requests. A generated interpretation can remain tentative without weakening a proved move claim.
5. **Test the intervention later.** On an unseen board, first ask which reply the learner would consider. Then name the check and ask for a defense or mate. Solving only after the cue suggests testing reply generation. Calling everything mate warrants a position with a legal escape or block. The four drills count only first submissions and treat hints as practice. Fresh contrary evidence can retire a suggestion. Use both safe and unsafe opportunities in later games before making claims about transfer.

[Compare other forecasts](../coach-studio/README.md) · [Other studies and checks](../field-checks/README.md)
