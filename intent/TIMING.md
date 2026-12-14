# What did you mean by “develop”?

White and Black reached **1.d4 d5 2.Nc3 c6 3.Bf4 Nd7 4.e4 dxe4 5.Nxe4**. Black played **5...Nb6**. The game continued **6.Nf3 Bf5**. The engine also considered **5...Ngf6** on move five.

Suppose the player says, “I wanted to play ...Nb6 first and develop next turn.” A coach can use a single question to distinguish two intentions.

> Does it matter that the g8-knight comes out next, or would you also be happy to develop the c8-bishop?

## If the g8-knight matters

After the actual **6.Nf3**, **6...Nf6** works in the search. Give the player another plausible White reply.

> What would change after **6.Qe2**? Imagine **6...Nf6 7.Nd6+**. What happens to the e7-pawn when that knight leaves e4?

The knight has uncovered the line from Qe2 to Ke8. The e7-pawn is now pinned. **...exd6** is illegal. The knight checks the king and attacks the bishop on c8. Black's only legal answers are **7...Kd7** and **7...Qxd6**, when **8.Bxd6** can take the queen. The other legal move of the g8-knight, **6...Nh6**, allows the same check. On that branch the engine preferred **7.Bxh6**, taking the knight directly. With **6.Nf3** instead, the e7-pawn can answer **7.Nd6+** with **...exd6**.

## If either piece will do

> Try moving the bishop to e6. Which two problems does that solve?

**6...Be6** moves the bishop off the fork square and puts it on the e-file. After **7.Nd6+**, **7...exd6** is legal. The original plan to develop remains viable. A question about a particular knight has a different answer.

## Evidence

These are separate estimates from Black's side, using 65,536 nodes for each continuation group in the complete reply search.

| White's sixth move | Best g8-knight move | Best other continuation | Cost to White of choosing this reply |
|---|---|---|---|
| Nf3, played | Nf6, −66 cp | Nd5 from b6, −66 cp | 0 cp |
| Qe2, alternative | Nh6, −301 cp | Be6, −59 cp | 7 cp |

A separate check tests the teaching move itself. At 262,144 nodes per search, the estimates below are from **White's side**. The lesson is partly about noticing when to stop looking for a fork.

| Sixth moves | Unrestricted search for White | White plays 7.Nd6+ |
|---|---|---:|
| Nf3 Nf6 | +56 cp, Nc5 | −434 cp |
| Qe2 Nf6 | +473 cp, Nd6+ | +477 cp |
| Qe2 Nh6 | +303 cp, Bxh6 | +209 cp |
| Qe2 Be6 | +61 cp, Nc5 | −452 cp |

The effect of the check survived both tested budgets. The apparent four-centipawn improvement when a search is restricted to its own preferred move is ordinary search noise. The files include every checked continuation. Run `python src/timing.py` to inspect them.

The single ordinary reply search returned **6.Nf3**. The ordinary four-line search and the goal-aware shortlist both included **6.Qe2**. The educational step is to test the student's intended continuation on each board, then let them change the intention.

In the separate shared-group ambiguity check at 8,192 nodes, the hypothetical cost was 98 cp for moving the g8-knight next and 13 cp for allowing any home minor. No recorded intention was used in the experiment. The legal checks in `test_plan.py` establish how the pin works. They do not establish which move wins a game.

```sh
python src/ask.py --history "d4 d5 Nc3 c6 Bf4 Nd7 e4 dxe4 Nxe4" \
    --played Nb6 --instead Ngf6 --after Qe2 --mode facts
```

Substitute `--mode full --nodes 65536` for a live grouped search. The CLI jointly evaluates both interpretations. Splitting the “other” continuations into finer groups can change estimates slightly compared with the two-group table.
