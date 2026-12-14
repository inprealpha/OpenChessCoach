# SPDX-License-Identifier: AGPL-3.0-or-later
"""Descriptive January check of the later 50% rule in the original held-out accounts."""
from pathlib import Path
import json
from policy import load
from replication import replay, results


if __name__ == '__main__':
    _, test, roots = load()
    out = results(replay(test, roots))
    print('Supported January cases where the generated question occurred next', out['n'], flush=True)
    print('Selective minus equal expected random budget', out['deltas']['gate minus random'], flush=True)
    Path('january_rule.json').write_text(json.dumps(out, indent=2) + '\n')
