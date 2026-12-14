"""Select the positions to re-search before any deeper label is loaded."""

import json
import sys
from pathlib import Path

import omissions
from selection import fixed, horizon, load_games, turns

folder = Path(sys.argv[1])
series, priors = load_games(folder, True)
weights = omissions.fit(turns(series, priors))
rate = weights["errors"] / weights["training"]
data, counts = horizon(series)
print("Horizon checks", counts)
del series, priors
g, p = load_games(folder, False)
queries = []
shortlists = []
for i, seq in enumerate(turns(g, p)):
    shortlist = sorted((x for x in seq if x.allowed), key=lambda x: (-x.v["ratio"], x.ply))[:4]
    shortlists.append([x.ply for x in shortlist])
    for ply in sorted(set(fixed(i, seq).values()) - {None}):
        m = g[i]["moves"][ply - 1]
        queries.append(dict(id=f"{i}-{ply}", f=m["fenBefore"], t=m["fenAfter"], u=m["uci"]))
print("Fixed selections", len(queries))
(folder / "requests.json").write_text(
    json.dumps(dict(horizon=data, real=queries, shortlists=shortlists, omittedRate=rate))
)
