# Did the king have to take?

“Only the king could take” asks whether another piece can capture. “The king had to take” asks whether **any other reply** works. An empty escape square can change the second answer while leaving the first intact.

[Read the worked example](REPORT.md) · [Try the worksheet](blind/worksheet.md) · [Review the proposed interface](IMPLEMENTATION.md) · [Reproduce the study](REPRODUCE.md)

Start with the [first four pairs](examples.json) and reserve [four later pairs](later.json). Each entry starts from the standard position, follows a public UCI move history and contains two recorded continuation moves. Keep those moves hidden while testing. On the first board of each pair there is a legal move that demonstrates the stated possibility. On the second, complete enumeration rules it out. Use the [first answer sets](rules-receipt.json) and [later answer sets](later-receipt.json) to grade. A recorded reply can miss a legal alternative.

An independent replay checks all 16 boards, the 151 legal replies and the four worksheet questions. Run in this directory using Python 3.12 and Node 24. These checks need neither the historical game archive nor a model.

```sh
python3 -m pip install chess==1.11.2
python3 -B ../field-checks/boards.py
node grading/self-test.mjs
node grading/score.mjs grading/response-a.json
node grading/score.mjs grading/response-b.json
node grading/score.mjs grading/lexical.json
```

The two model contexts each scored 18/18 on one authored worksheet. The keyword baseline scored 14/18. Both the board and the 18 prompts were shared. The next test should compare the suggested question against letting the player choose directly.

[Related legality study](../agent-trial/README.md) · [All supplemental checks](../field-checks/README.md)
