"""Predeclared retrieval, deployment, and depth-stability comparisons."""
from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median
from random import Random

from bench import REF, read, record_path
from plan import MATE, INF, digest, ordinary, price, quiet, replay, shortlist, values


def table(path):
    p=record_path(path)
    if not p.exists() and Path(str(p)+'.gz').exists():
        p=Path(str(p)+'.gz')
    if not p.exists():
        return {}
    return {x["key"]:x for x in read(p)}


def subset(rows, ids):
    return {q:rows[q] for q in ids}


def subsets(record, limit=100):
    skim, rows = record["skim"], record["full"]
    pv1 = [r[1] for r in record["pv1"]]
    pv4 = [r[1] for r in record["pv4"]]
    exact = ordinary(rows)
    return {"PV1":(pv1, "pv1"), "PV4":(pv4, "pv4"),
            "Random4":(sorted(rows, key=lambda q:digest("random4",record["key"],q))[:4],None),
            "Skim-low4":(ordinary(skim)[:4],"skim"),
            "Skim-both4":(shortlist(skim,4,limit),"skim"),
            "Oracle1":(exact[:1],"full"), "Oracle4":(exact[:4],"full")}


def tags(case, rows, limit=100):
    b = replay(case["history"])
    b.push_uci(case["played"])
    t,q,c,v=price(rows,limit)
    k,r,u=values(rows[q])
    m=b.parse_uci(q)
    free=q==ordinary(rows)[0]
    return dict(price=t, q=q, cost=c, v=v, ordinary=free,
                rank=1+sum(values(row)[2]<u for row in rows.values()),
                quiet=quiet(b,m), possible=k!=-INF,
                blocked=all(row[0] is None for row in rows.values()),
                clear=all(row[0] is not None for row in rows.values()),
                check=b.gives_check(m), capture=b.is_capture(m),
                mate=any(row and abs(row[0])>MATE//2 for row in rows[q]),
                kind=case["goal"]["kind"])


def stats(items, limit=100, threshold=50):
    data=defaultdict(list)
    rowtags=[]
    for case,record in items:
        rows=record["full"]
        t,q,c,v=price(rows,limit)
        rowtags.append(tags(case, rows,limit))
        for name,(ids,method) in subsets(record,limit).items():
            chosen=subset(rows,ids)
            found,_,_,_=price(chosen,limit,v)
            deployed,pick,_,own_v=price(chosen,limit)
            claim,_,_,_=price({pick:rows[pick]},limit,v)
            assert 0<=found<=t and deployed>=found and found==claim
            searched=sum(int(bool(row)) for pair in chosen.values() for row in pair)
            nodes=REF*searched
            if method=="full":
                nodes=record["costs"]["full"][0]
            elif method:
                nodes+=record["costs"][method][0]
            data[name].append(dict(found=found,est=deployed,miss=t-found,bias=own_v-v,err=abs(t-deployed),
                                   hit=found>=threshold, positive=t>=threshold, flagged=deployed>=threshold,
                                   nodes=nodes))
    return rowtags,data


def fmt_counts(seq):
    return ", ".join(f"{k}={v}" for k,v in sorted(Counter(seq).items()))


def paired_ci(x,y):
    rng=Random(8675309)
    d=[a-b for a,b in zip(x,y)]
    if not d: return "—"
    draws=sorted(sum(rng.choices(d,k=len(d)))/len(d) for _ in range(4000))
    return f"{mean(d):+.3f} [{draws[99]:+.3f}, {draws[3899]:+.3f}]"


def report(items):
    if not items: return
    tags_,methods=stats(items)
    n=len(items)
    pos=[x for x in tags_ if x["price"]>=50]
    print("Cases",n,"replies",sum(len(r["full"]) for c,r in items))
    print("Goals",fmt_counts(x['kind'] for x in tags_))
    print("Primary positives",len(pos),"goals",fmt_counts(x['kind'] for x in pos))
    print("All cases, any impossible q",sum(not x['clear'] for x in tags_),"never possible",sum(x['blocked'] for x in tags_))
    print("Positive maximizing witness",fmt_counts(k for x in pos for k in ('quiet','possible','blocked','check','capture','ordinary','mate') if x[k]))
    print("Quiet & possible",sum(x["quiet"] and x["possible"] for x in pos),"rank>1",sum(x["rank"]>1 for x in pos),"rank>4",sum(x["rank"]>4 for x in pos))
    print("Any relevant mate score in maximizing witness",sum(t['mate'] for t in tags_))
    print("Any mate in all replies",sum(any(x and abs(x[0])>MATE//2 for p in r['full'].values() for x in p) for c,r in items))
    for key in ("skim","pv1","pv4","full"):
        entries=[r['costs'][key] for c,r in items]
        times=sorted(x[3] for x in entries)
        depths=[s[2] for c,r in items for p in r[key].values() for s in p if s] if key in ('skim','full') else [s[2] for c,r in items for s in r[key]]
        print(key, "nodes,calls,final-bound", [sum(x[i] for x in entries) for i in range(3)], "median/p95 sec",round(median(times),3),round(times[int(.95*n)],3), "median depth",median(depths))
    print("method | verified | flagged | false flags | missed cp | anchor error | deploy MAE | mean nodes")
    for method,d in methods.items():
        print("%s | %s | %s | %s | %.1f | %.1f | %.1f | %.0f" % (method,sum(x['hit'] for x in d),sum(x['flagged'] for x in d),
              sum(x['flagged'] and not x['positive'] for x in d),*(mean(x[k] for x in d if k!='bias' or x[k]<MATE//2) for k in ['miss','bias','err','nodes'])))
    print('Anchor comparisons excluded due to mate', {name:sum(x['bias']>=MATE//2 for x in d) for name,d in methods.items()})
    for name in ("PV4","Skim-low4","Oracle4"):
        print("Skim-both4 minus",name,"retrieval rate, paired bootstrap",
              paired_ci([x['hit'] for x in methods["Skim-both4"] if x['positive']],[x['hit'] for x in methods[name] if x['positive']]))
    print("Sensitivity, L, threshold, positives, PV4 hit, skim-both hit")
    for limit in [50,100,150]:
        _, ms=stats(items,limit,limit/2)
        print(limit,limit//2,sum(x['positive'] for x in ms['PV4']),sum(x['hit'] for x in ms['PV4']),sum(x['hit'] for x in ms['Skim-both4']))
    print("Static any-block, hit/flagged",sum(not t['clear'] for t in pos),sum(not x['clear'] for x in tags_))
    nontrivial=[(c,r) for (c,r),x in zip(items,tags_) if not x['blocked']]
    if nontrivial:
        nt, ms=stats(nontrivial)
        print("Excluding unavailable after all q",len(nt),sum(x["price"]>=50 for x in nt),{k:sum(x['hit'] for x in d) for k,d in ms.items()})


def audit_compare(items):
    print("Deeper independent all-q re-search",len(items))
    if not items:return
    data=defaultdict(list)
    errors=[]
    for case,record,deep in items:
        rr,dr=record['full'],deep['full']
        t,q,_,v=price(dr)
        assert set(dr)==set(rr)
        t0,q0,_,_=price(rr)
        errors.append(abs(t0-t))
        for name,(ids,method) in dict(subsets(record),All=(list(rr),None)).items():
            probe=subset(rr,ids)
            est,pick,_,_=price(probe)
            verified=price({pick:dr[pick]},anchor=v)[0]
            could_find=price(subset(dr,ids),anchor=v)[0]
            data[name].append((int(t>=50), int(est>=50), int(t>=50 and est>=50),
                               int(verified>=50 and est>=50), int(could_find>=50),abs(est-t)))
    print("Depth change in price, median/mean/max",median(errors),round(mean(errors),1),max(errors))
    print("Method | deep positives | ref flags | same board positive | chosen reply holds | set contains witness | MAE")
    for name,rows in data.items():
        print(name,*[sum(x[i] for x in rows) for i in range(5)], round(mean(x[5] for x in rows),1),sep=" | ")


def all_items():
    cases=table("cases.jsonl")
    ref=table("reference.jsonl")
    aud=table("audit.jsonl")
    items=[(cases[k],v) for k,v in ref.items() if 'full' in v]
    deep=[(c,r,aud[c['key']]) for c,r in items if c['key'] in aud and 'full' in aud[c['key']]]
    return items, deep


if __name__=="__main__":
    items,deep=all_items()
    report(items)
    audit_compare(deep)
