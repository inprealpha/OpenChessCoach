"""Find comparable quiet defending replies which disagree on whether G is cheap."""
import chess
from plan import Goal, INF, ordinary, price, quiet, replay, values
from report import all_items


def matched(case, row, margin=30, pass_cost=20, fail_cost=80):
    b = replay(case["history"])
    b.push_uci(case["played"])
    out=[]
    rows = row["full"]
    v = price(rows)[3]
    good, bad = [], []
    for q,pair in rows.items():
        k,r,u = values(pair)
        if k==-INF or u-v>margin or not quiet(b,b.parse_uci(q)):
            continue
        if u-k<=pass_cost:
            good.append(q)
        if u-k>=fail_cost:
            bad.append(q)
    for q in good:
        for w in bad:
            out.append((q,w))
    return out


def show(case,row,ids):
    b = replay(case["history"])
    goal = Goal(**case["goal"])
    a = b.parse_uci(case["played"])
    h = b.parse_uci(case["now"])
    print(case['key'],b.san(a),"vs",b.san(h),goal.label(),case["grade_cp"],chess.Board().variation_san(b.move_stack))
    b.push(a)
    rows=row["full"]
    ords=ordinary(rows)
    print("  pv1,pv4", [b.san(b.parse_uci(p[1])) for p in row['pv1']+row['pv4']])
    print("  top, price",b.san(b.parse_uci(ords[0])),price(rows))
    for q in dict.fromkeys(ids):
        san=b.san(b.parse_uci(q))
        b.push_uci(q)
        print("    ",san,ords.index(q)+1,*[None if not r else (r[0],b.san(b.parse_uci(r[1]))) for r in rows[q]])
        b.pop()


if __name__=="__main__":
    items,deep=all_items()
    unpaired=paired=0
    for c,r in items:
        ps=matched(c,r)
        if not ps: continue
        paired+=1
        orig={p[1] for p in r['pv4']+r['pv1']}
        qs=[(g,q) for g,q in ps if q not in orig]
        if qs:
            unpaired+=1
            show(c,r,qs[0])
    print("Matched",paired,"incl a novel q",unpaired)
