# Which recapture lets the opponent mate?

Start with a position from a completed public game, just after a capture. Two pieces can take back on the same square. Neither recapture gives check. Ask the player to mark either recapture, both or neither as allowing mate on the next move. Let them try a mating move or show a defense before revealing the answer.

This [72-position bank](bank.json) has 144 recapture branches. Each position starts one capture before the decision. Earlier game histories stay outside this package. The branches are legal possibilities. The file offers no information about which recapture the original player selected.

| Branch | Count | What the verifier establishes |
|---|---:|---|
| Mate | 60 | The proposed attack is the only immediate mate. |
| Blocked | 36 | Exactly one friendly piece blocks the route. Removing it from a temporary board permits the named check. No other immediate mate exists on the actual board. |
| Defended | 48 | The proposed check has one legal answer. No other immediate mate exists. |

Twenty-four positions pair mate with a blocked route and 24 pair it with a defended check. The controls include 12 blocked and defended pairs, six with both checks defended and six where either recapture permits mate. For the latter six, the bank supplies a separate legal move that avoids immediate mate. The optional two-move check covers the 84 surviving recaptures and six alternatives. Surviving that search says little about the value of the resulting position.

## Verify the board claims

Run in this directory with Python 3.11 or later. No engine, credentials or game downloads are needed after installing the rules library.

```sh
python3 -m pip install chess==1.11.2
python3 -B bank.py bank.json --horizon
python3 -B proof_faults.py bank.json
```

[The rules verifier](bank.py) replays the capture and derives the branches, witnesses and verdicts from each setup and proposed attack. It rejects repeated decision boards. The [negative tests](proof_faults.py) check 600 corrupted records. Each exercise key comes from its local setup and capture.

The release uses version 2 of the bank. Its SHA-256 is `28c4006d3afee305a8f9836949fa8b266dc6c3140fd3ff711c349dcf2f2fa98a`. The [four-question comparison](../personal-protocol/REPRODUCE.md) still excludes the complete set of earlier teaching placements, using a separate unordered set of placement hashes.

## Cross-check with a second rules implementation

The optional [Stockfish replay](perft.py) uses only the Python standard library and a separate native [Stockfish 17.1](https://github.com/official-stockfish/Stockfish/releases/tag/sf_17.1) executable. If the binary is on the search path, run `python3 -B perft.py stockfish`. Supply its local path in place of `stockfish` otherwise.

This check uses Stockfish’s board display and one-ply move enumeration. It checks the 72 setup captures, then all **5,326 opponent replies** to the 144 recaptures and six alternative moves. It distinguishes mate from stalemate, checks every unique defense and repeats the blocked checks on temporary boards with the named blocker removed. It makes no evaluation search. The longer mate-in-two check remains in `bank.py`.

## Origin of the positions

The original check matched 72 complete prefixes totaling 3,122 plies across the two pinned public sources. All 72 histories had different first 16 plies. The complete prefixes and source-matching utility are omitted here. The released check begins with the supplied setup board. It cannot verify preceding play, source assignment or repetition history.

| Public source | Local name inside `inputs` | Prefixes |
|---|---|---:|
| [January 2013 standard rated games](https://database.lichess.org/standard/lichess_db_standard_rated_2013-01.pgn.zst), Lichess contributors, [CC0](https://database.lichess.org/) | `lichess_db_standard_rated_2013-01.pgn.zst` | 60 |
| [Chess Game Dataset, version 1](https://www.kaggle.com/datasets/datasnaek/chess), Mitchell J and Lichess contributors, marked CC0, also available in the [pinned mirror](https://github.com/gevorgmarg1/chess-game-dataset-lichess/tree/10dc6bb5a6dfd76c3e4b3f73e760e6d0d23c4212) | `games.csv` | 12 |

These public positions may still be searchable. The examples cannot estimate how frequently such decisions occur or how much a lesson helps.

[Other studies and checks](../field-checks/README.md) · [Source overlap](../PROVENANCE.md)
