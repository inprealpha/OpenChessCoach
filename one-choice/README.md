# One position to open a coaching session

[Start with the 45-second lesson](one-choice/README.md) · [Read the independent challenge](one-judge/FINDINGS.md) · [Inspect the chess counterexample](one-choice/METHODS.md)

**Keep the opening simple.** Let the player take one turn or ask to see the answer. A single accepted request can change the next lesson. One player gets to find the opponent’s reply. Another is shown that reply and gets to find a defense. The optional second move happens only when requested.

An independent model reviewer preferred the adaptive policy on one of 50 synthetic scenarios. Both policies made identical choices on the other 49. No human learning was measured. A separate chess counterexample shows that the coach can reverse which skill appears weaker just by changing the bad move it demonstrates.

## Reproduce

From this directory, use Python 3.12. The following commands verify the policy, replay the independent review and compare regenerated results with the original checksums. The identity key has already been revealed.

```sh
cd one-choice
sha256sum -c frozen.sha256
python3 -B examples.py
python3 -B -m unittest
python3 -B audit.py
cd ../one-judge
sha256sum -c frozen.sha256
python3 -B evaluate.py check
python3 -B evaluate.py blind
python3 -B evaluate.py reveal
python3 -B evaluate.py third ../one-choice/lesson_scored.py 20a9b4f4b25129c2c9b603fc2ef63d2738af31966c2ad3ade34790504bd32218
sha256sum -c results.sha256
```

The optional legal-move enumeration uses `chess==1.11.2`. Run `python3 -B imbalance.py` from the inner `one-choice` directory with that package installed. The [request format](one-choice/SCHEMA.md) covers the board selectors. The additional optional side and practice controls are demonstrated in [examples.py](one-choice/examples.py).
