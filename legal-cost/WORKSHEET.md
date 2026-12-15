# Compare two legal examples

Set before computing any policy totals or looking at individual evaluations. This is a small diagnostic for instructional trade-offs, separate from [the primary study](PROTOCOL.md). The examples, their order and the answers are reproducible. A new reader can disagree.

Select the first 12 differences in each account block, in sample order, between the first non-king answer and captures first then the least valuable piece. Take these differences without consulting Maia, Stockfish, the game response or any later result. Shuffle which is A by a deterministic hash per item. In both cases a non-king move answers check.

Three separate language-model readers get identical text. They see the board with turn, side that moved, last move and two answers in SAN. They may use a chess rules library but no chess analysis engine or human-move model. They cannot inspect the source games or selector. No reader sees grades, the other readers' responses or selector names.

**First question.** Which move makes it easier to see *how* the king can stay? Imagine showing one move to a beginner on a board, without any arrows or follow-up. Prefer an easy-to-trace proof. A tie is fine.

**Second question.** Which would you rather show as the single example, bearing in mind the risk that the beginner copies it when playing? You can change your answer. A tie is fine. Give a short reason.

Count A, B and ties on each dimension, and at least two readers choosing the same move. Check disagreement between perceived ease and which examples leave a poor position under search. Look for counterexamples. This measures language-model preferences on a small, selected set only. Readers can have common priors. Their votes cannot establish human clarity, harm, learning, statistical significance or a product winner.
