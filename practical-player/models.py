"""Fit the context model without consulting the held-out player's records."""

import random
import numpy as np
import pandas as pd
from scipy.special import logit
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline


def targets(df, threshold=120):
    # A means moving the targeted piece. B means every other legal move.
    d = df.copy()
    d["early"] = d.game < 10
    d["fold"] = d.player % 5
    d["best"] = np.maximum(d.cf, d.co)
    d["delta"] = d.cf - d.co
    d["direction"] = np.where(d.delta.abs() >= threshold, np.sign(d.delta), 0)
    d["wrong"] = np.where(d.direction == 1, 1 - d.moved, d.moved)
    d["loss"] = (d.best - d.acf).clip(0)
    d["severe"] = (d.loss >= threshold).astype(int)
    d["prior_loss"] = (d.cp - d.pactual).clip(0)
    d["clean"] = (d.prior_loss <= 60) & (d.best.abs() <= 400)
    d["new_eco"] = False
    for i, g in d.groupby("player"):
        d.loc[g.index, "new_eco"] = ~g.eco.isin(g.eco[g.early])
    return d


def features(d, control="full"):
    # Inputs must all be available prior to the player's response.
    z = pd.DataFrame(index=d.index)
    z["rating"] = d.rating
    z["opponent_rating"] = d.orr
    z["rating_curvature"] = ((d.rating - 1500) / 400) ** 2
    z["white"] = d.white
    z["base"] = np.log1p(d.base)
    z["inc"] = np.log1p(d.inc)
    z["ply"] = np.log(d.ply)
    z["material"] = d.material.clip(-10, 10)
    z["men"] = d.total_pieces
    z["own_target"] = d.own_target
    z["defenders"] = np.minimum(d.defenders, 3)
    z["attackers"] = np.minimum(d.attackers, 3)
    z["undefended"] = d.defenders == 0
    z["cheaper"] = d.cheap
    z["pinned"] = d.pinned
    z["a"] = np.log1p(d.nA)
    z["b"] = np.log1p(d.choices - d.nA)
    z["n_checks"] = np.log1p(d.n_check)
    z["n_captures"] = np.log1p(d.n_cap)
    for name, vals in [("attacker", range(1, 6)), ("piece", range(2, 5))]:
        for i in vals:
            z[name + str(i)] = d[name] == i
    # Strength and direction of the search results, clipped for mate scores.
    z["score"] = np.arcsinh(d.best.clip(-1500, 1500) / 120)
    z["abs_score"] = abs(z.score)
    z["before"] = np.arcsinh(d.cp.clip(-1500, 1500) / 120)
    z["prior_loss"] = np.log1p(d.prior_loss.clip(0, 1000) / 30)
    z["gap"] = np.arcsinh(d.delta.clip(-1600, 1600) / 100)
    z["near_gap"] = np.tanh(d.delta / 60)
    z["abs_gap"] = abs(z.gap)
    z["abs_near_gap"] = abs(z.near_gap)
    z["prior_rating_x_gap"] = (z.rating - 1500) * z.abs_gap
    z["available_time_x_gap"] = (z.base - 2.3) * z.abs_gap
    z["a_check"] = d.f_check
    z["b_check"] = d.o_check
    z["a_capture"] = d.f_capture
    z["b_capture"] = d.o_capture
    z["best_checks"] = np.where(d.delta >= 0, d.f_check, d.o_check)
    z["best_captures"] = np.where(d.delta >= 0, d.f_capture, d.o_capture)
    if control != "no_policy":
        z["policy"] = logit(d.maia_A.clip(0.0001, 0.9999))
        z["p_move"] = d.maia_A
        z["abs_policy"] = abs(z.policy)
        z["entropy"] = d.entropy
        z["peak"] = np.maximum(d.a_max, d.b_max)
        z["best_policy"] = np.log(
            np.maximum(np.where(d.delta >= 0, d.p_f, d.p_o), 0.0001)
        )
        z["both_policy"] = np.log((d.p_f + d.p_o).clip(0.0001))
        z["right_policy"] = np.where(d.delta >= 0, z.policy, -z.policy)
        z["best_x_gap"] = z.best_policy * z.abs_near_gap
        z["right_x_gap"] = z.right_policy * z.abs_gap
        z["policy_x_gap"] = z.policy * z.abs_gap
        z["rating_x_right"] = (z.rating - 1500) * z.right_policy
        z["rating_x_best"] = (z.rating - 1500) * z.best_policy
        z["rating_x_policy"] = (z.rating - 1500) * z.policy
    return z.to_numpy(dtype=float)


def fit(d, control="full", use_trees=False):
    x = features(d, control)
    pred = {}
    for outcome in ["moved", "severe", "wrong"]:
        use = (d.direction != 0) if outcome == "wrong" else np.ones(len(d), dtype=bool)
        pred[outcome] = np.zeros(len(d))
        for k in range(5):
            train = (d.fold != k) & d.early & use
            test = (d.fold == k) & use
            if use_trees:
                from sklearn.ensemble import HistGradientBoostingClassifier

                model = HistGradientBoostingClassifier(
                    learning_rate=0.065,
                    max_leaf_nodes=12,
                    max_iter=100,
                    min_samples_leaf=60,
                    l2_regularization=4,
                    early_stopping=False,
                    random_state=134,
                )
            else:
                model = make_pipeline(
                    StandardScaler(),
                    LogisticRegression(C=0.1, solver="lbfgs", max_iter=1000),
                )
            model.fit(x[train], d.loc[train, outcome])
            pred[outcome][test] = model.decision_function(x[test]).clip(-8, 8)
    return pred


def records(d, pred, shuffle=True):
    # Only targets, group membership and fitted log odds leave this function.
    # Account blocks appear in narrow rating neighborhoods. All rows are shuffled.
    blocks = []
    rnd = random.Random(775)
    for i, g in d.groupby("player"):
        early = g[g.early]
        pair = [[], []]
        for j, t in g.iterrows():
            z = [
                int(t.moved),
                int(t.severe),
                int(t.direction),
                int(t.clean),
                int(t.new_eco),
            ]
            z.extend(round(float(pred[y][j]), 7) for y in ["moved", "severe", "wrong"])
            pair[int(not t.early)].append(z)
        if shuffle:
            for block in pair:
                rnd.shuffle(block)
        blocks.append((early.rating.mean(), i, pair))
    blocks.sort(key=lambda t: t[0])
    neighborhoods = [blocks[j : j + 6] for j in range(0, len(blocks), 6)]
    if len(neighborhoods[-1]) < 4:
        last = neighborhoods.pop()
        neighborhoods[-1].extend(last)
    assert len({pid for group in neighborhoods for _, pid, _ in group}) == len(blocks)
    assert sum(len(group) for group in neighborhoods) == len(blocks)
    gaps = [
        abs(s[0] - t[0])
        for group in neighborhoods
        for t in group
        for s in group
        if t != s
    ]
    if shuffle:
        rnd.shuffle(neighborhoods)
        for group in neighborhoods:
            rnd.shuffle(group)
    return [[[s[2][0], s[2][1]] for s in group] for group in neighborhoods], float(
        np.median(gaps)
    )


def aggregate(d):
    def block(g):
        in_play = g[g.direction != 0]
        return dict(
            players=int(g.player.nunique()),
            games=int(g[["player", "game"]].drop_duplicates().shape[0]),
            n=int(len(g)),
            moved=int(g.moved.sum()),
            severe=int(g.severe.sum()),
            required=int(len(in_play)),
            wrong=int(in_play.wrong.sum()),
            must_move=int((g.direction == 1).sum()),
            must_stay=int((g.direction == -1).sum()),
            mistakenly_moved=int(g.loc[g.direction == -1, "moved"].sum()),
            mistakenly_stayed=int((1 - g.loc[g.direction == 1, "moved"]).sum()),
            severe_wrong=int(
                ((g.direction != 0) & (g.severe == 1) & (g.wrong == 1)).sum()
            ),
            loss_even_with_right_group=int(
                ((g.direction != 0) & (g.wrong == 0) & (g.severe == 1)).sum()
            ),
            profile_coverage_both=int(
                (
                    g.groupby("player").direction.agg(
                        lambda w: max(w) == 1 and min(w) == -1
                    )
                ).sum()
            ),
        )

    result = {}
    for label, g in [
        ("early", d[d.early]),
        ("later", d[~d.early]),
        ("later_clean", d[(~d.early) & d.clean]),
        ("later_new_opening", d[(~d.early) & d.new_eco]),
        ("later_same_piece", d[(~d.early) & (d.own_target == 1)]),
    ]:
        result[label] = block(g)
    result["response_depth_median"] = [float(np.median(d.df)), float(np.median(d.do))]
    return result


def compare_deep(d, high):
    cols = ["player", "game", "ply"]
    a = d.merge(high, on=cols, suffixes=["", "_deep"], validate="one_to_one")
    assert len(a) == len(high)
    strong = a.direction != 0
    hard = a.severe == 1
    serious = (~a.early) & (a.direction_deep != 0) & (a.severe_deep == 1)
    inside = serious & (a.wrong_deep == 0)
    return dict(
        n=len(a),
        later_gap_and_loss=int(serious.sum()),
        later_loss_within_better=int(inside.sum()),
        direction_agreement=int((a.direction == a.direction_deep).sum()),
        severe_agreement=int((a.severe == a.severe_deep).sum()),
        severe=int(hard.sum()),
        severe_confirmed=int((hard & (a.severe_deep == 1)).sum()),
        severe_deep=int(a.severe_deep.sum()),
        required=int(strong.sum()),
        required_confirmed=int((strong & (a.direction == a.direction_deep)).sum()),
        required_deep=int((a.direction_deep != 0).sum()),
        reversed=int(((a.direction * a.direction_deep) == -1).sum()),
        clean=int(a.clean.sum()),
        clean_confirmed=int((a.clean & a.clean_deep).sum()),
        depths=[float(np.median(a.df_deep)), float(np.median(a.do_deep))],
    )
