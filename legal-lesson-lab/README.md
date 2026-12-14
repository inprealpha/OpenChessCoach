# Can the king take it?

> **Release note.** The sample PGN is a constructed demonstration. It reaches the original tactical decision by a different move order. No complete source game or date is included.


A small postgame chess coach, six paired lessons and four tests from different games. It runs locally in a terminal.

**The main result** is that a verified question travels across games. A six-lesson bank matched the same king action, checking piece type and guarding piece type in 35 of 58 screened February decisions. Searching for a new illustration in each of the player's own games produced ten tightly matched pairs. The two methods covered 41 decisions together. These counts measure exercise availability. Nobody received coaching in the archive study.

The archive counts refer to accounts. Several accounts may belong to one person.

The language model helped design hypotheses and comparisons. A simple automatic search matched its prediction quality. I would use the agent to propose a new test when an existing explanation fails, or to interpret a question the player volunteers. Ordinary grading, retrieval and scheduling can run locally.

[Read the experiment](REPORT.md) · [Check the methods and rebuild](REPRODUCE.md) · [See the implementation notes](INTEGRATION.md)

## Try a lesson

Use Python 3.12 or newer in a virtual environment. The lessons require only the open-source `chess` package. No model key, network service or engine is needed after installation.

```bash
python3 -m pip install -r requirements.txt
python3 coach.py play 01
python3 transfer.py play 01
```

Choose a move on each board. Type SAN such as `Nxc3`, UCI such as `d5c3`, or `?` to skip. The board faces the side to move. Uppercase pieces are White. Feedback waits until both decisions. The first exercise compares two legal branches from one game. The transfer exercise asks for an unhinted move from a different game.

| Command | What it does |
|---|---|
| `python3 demo.py` | Shows the worked example, recorded agent choices and aggregate results from the historical replay. Contains spoilers. |
| `python3 coach.py catalog` | Lists available exercises for each position. |
| `python3 coach.py play 01 --task take` | Asks whether the king can take the checking piece. |
| `python3 coach.py play 02 --task flight` | Tests an apparent escape square. |
| `python3 coach.py play 01 --task repair` | Asks for a defensive move in the game. |
| `python3 transfer.py play 02` | Tests the same question in a new position, with no advance hint. |
| `python3 -m unittest -q test_coach` | Runs 43 offline tests, including deliberate failures. |

Study numbers 01, 02, 04 and 06 include transfer games. A move that avoids a mate on the next ply may still be poor. The coach labels that narrow result explicitly. A published candidate and one alternative defense also passed two deeper engine checks.

## Review a completed game

This optional path needs a local Stockfish executable. The commands below assume `stockfish` is on the search path. You can supply `--engine /path/to/stockfish` instead.

```bash
python3 review.py
python3 review.py --automatic
python3 review.py --play
```

The first command reviews a bundled public game with names removed. The second asks whether the same incident warrants a recurring prompt. It stays quiet because one game supplies too little evidence. The third opens a verified comparison from another game.

For a local PGN containing one player's finished standard games, oldest first, use `python3 review.py games.pgn --identify --play`. The player name is entered locally. For a file where that player is always White, `--color white` also works. Add `--automatic` for the stricter recurrence rule. The program reconstructs a bounded record in memory and examines the latest eligible game. It does not retain the entered name or write a user profile. It deliberately covers one type of capture mistake. Many games have no suitable lesson.

## What was actually run

I authored the proposed tests and the sample routing decisions as the designing AI agent. The program replays them and independently checks all chess claims used in the lessons. There were no paid model calls and no live language-model endpoint in the experiment. The eight learner questions are fictional. The chess decisions and the archival evaluation come from public Lichess games.

The package includes examples with names removed, local rules, aggregate measurements and a replication runner. Stockfish, its networks and the full game archives are separate downloads. The archive source is the [Lichess open database](https://database.lichess.org/) under CC0.

[Four legal questions](../personal-protocol/README.md) · [Other studies and checks](../field-checks/README.md)
