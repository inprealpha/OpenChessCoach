"""Counts fixed A/B/T ratings without treating the 72 votes as independent trials."""
import csv
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path

def majority(votes):
    counts = Counter(votes)
    key, count = counts.most_common(1)[0]
    return key if count >= 2 else "split"

def report():
    panel = json.loads(Path("panel.json").read_text())
    votes = list(csv.reader(Path("votes.tsv").read_text().splitlines(),delimiter="\t"))[1:]
    assert len(panel) == len(votes) == Path("cards.md").read_text().count("## ") == 24
    result = {}
    for offset, question in enumerate(["ease","show"],1):
        raw, decoded, items = Counter(), Counter(), Counter()
        choices = []
        for i, (answers, (index, first, row)) in enumerate(zip(votes,panel),1):
            assert i == index == int(answers[0])
            assert len(answers) == 7
            assert first == 'AB'[sha256(f'proof-display-{i}'.encode()).digest()[0] % 2]
            assert row[3] != 0
            selection = answers[offset::2]
            assert all(s in ('A','B','T') for s in selection)
            raw.update(selection)
            keys = ['tie' if s=='T' else 'first' if s==first else 'cheap' for s in selection]
            decoded.update(keys)
            choice = majority(keys)
            items[choice] += 1
            choices.append(choice)
        result[question] = dict(raw=raw,decoded=decoded,items=items,choices=choices)
    return result

if __name__=="__main__":
    print(json.dumps(report(),indent=2))
