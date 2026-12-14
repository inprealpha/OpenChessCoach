"""Out-of-budget witness reliability and exploratory branch diagnostics."""
from __future__ import annotations

from collections import Counter,defaultdict
from statistics import mean,median

from bench import audit_cases
from contrast import matched
from plan import MATE, least_cost_reply, ordinary, price, quiet, replay
from report import all_items, audit_compare, paired_ci, subsets, subset, table, tags


def guard(record,method,limit=100):
    ids,_=subsets(record,limit)[method]
    probe=subset(record['full'],ids)
    t,q,c,v=price(probe,limit)
    # The root is AFTER the proposal. Its ordinary engine score is from the
    # opponent's side, opposite the actor-to-move partition scores.
    anchor=min(v,-record['pv1'][0][0])
    guarded=price({q:probe[q]},limit,anchor)[0]
    return t,q,guarded


def reliability(deep,limit=100):
    outputs=defaultdict(list)
    for c,rec,aud in deep:
        rows=aud['full']
        t,q,cost,v=price(rows,limit)
        threshold=limit/2
        for method in ("PV1","PV4","Skim-low4","Skim-both4"):
            ids,_=subsets(rec,limit)[method]
            est,selected,guarded=guard(rec,method,limit)
            true=price({selected:rows[selected]},limit,v)[0]
            upper=price(subset(rows,ids),limit,v)[0]
            strong=guarded>=.7*limit
            flag=est>=threshold
            outputs[method].append(dict(positive=t>=threshold, flag=flag,
                valid=flag and true>=threshold, could=upper>=threshold,
                strong=strong, strong_valid=strong and true>=threshold))
    for name,xs in outputs.items():
        print(" ",name,{k:sum(x[k] for x in xs) for k in xs[0]})
    a,b=outputs["Skim-both4"],outputs["PV4"]
    for label in ("valid","could"):
        x=[s[label] for s in a if s['positive']]
        y=[s[label] for s in b if s['positive']]
        print("  Goal-aware minus PV4",label,"positive conditional rate",paired_ci(x,y),
            "discordant",sum(i and not j for i,j in zip(x,y)),sum(j and not i for i,j in zip(x,y)))


def controls(deep):
    counts=Counter()
    stable=[]
    for c,r,a in deep:
        orig=set(matched(c,r))
        repeated=set(matched(c,a))
        counts["original"]+=bool(orig)
        counts["deep"]+=bool(repeated)
        counts["both"]+=bool(orig and repeated)
        counts["same pair"]+=bool(orig&repeated)
        if orig&repeated:
            stable.append((c["key"],sorted(orig&repeated)))
    print("Quiet comparison pairs",dict(counts))
    print("Stable keys"," ".join(k for k,pairs in stable))


def direct_results(deep):
    direct=table("direct.jsonl")
    if not direct:return
    scores=[]
    retained=[]
    for c,r,a in deep:
        k=c["key"]
        if k not in direct:continue
        z=direct[k]
        free=z["free"][0]
        now=z["now"][0]
        delay=z["delay"][0]
        if max(abs(free),abs(now),abs(delay))>MATE//2: continue
        t,q,cost,v=price(a["full"])
        same=free-now<=40 and free-delay<=60 and abs(free)<=150
        if same:retained.append((c,r,a))
        scores.append(dict(same=same,positive=t>=50,now=now,free=free,delay=delay,
                           near=abs(now-delay)<=40,drift=abs(v-delay),
                           crossing=delay>now and delay-t<now,
                           strong_crossing=delay-now>=25 and delay-t-now<=-25))
    errors=sorted(x['drift'] for x in scores)
    print("Direct roots",len(scores),"anchor drift median, mean, p95",median(errors),round(mean(errors),2),errors[int(len(errors)*.95)])
    for feature in ('same','near','crossing','strong_crossing'):
        print(" ",feature,sum(x[feature] for x in scores),"positive",sum(x[feature] and x["positive"] for x in scores))

    print("Deep direct eligibility sensitivity",len(retained))
    if retained:reliability(retained)


def quiet_count(b,pv):
    copies=b.copy()
    n=0
    for move in pv.split():
        m=copies.parse_uci(move)
        if not quiet(copies,m):break
        n+=1
        copies.push(m)
    return n


def trace_results(deep):
    traces=table("traces.jsonl")
    if not traces:return
    counts=Counter()
    samples=[]
    for c,r,a in deep:
        k=c["key"]
        if k not in traces:continue
        t,q,cost,v=price(a["full"])
        if t<50:continue
        counts['positive']+=1
        answer=traces[k]
        assert q==answer["reply"]
        b=replay(c['history'])
        b.push_uci(c['played'])
        if not quiet(b,b.parse_uci(q)):continue
        counts['quiet q']+=1
        b.push_uci(q)
        keep,release=answer["branches"]
        if not keep or not release:continue
        counts['both available']+=1
        kq=quiet_count(b,keep[1])
        rq=quiet_count(b,release[1])
        for length in (1,2,3,4,5):
            counts[f'quiet through {length+1} keep']+=kq>=length
            counts[f'quiet through {length+1} both']+=min(kq,rq)>=length
        samples.append((min(kq,rq),kq,rq,k))
    print("Quiet prefixes of selected reply and continuation",dict(counts))
    print("Longest prefixes",sorted(samples,reverse=True)[:10])


def coverage(deep):
    summary=Counter()
    costs=[]
    for c,r,a in deep:
        t=tags(c,a["full"])
        if t["price"]<50:continue
        summary['positive']+=1
        summary['physical impossibility']+=not t["possible"]
        summary['quiet']+=t['quiet']
        summary['quiet and possible']+=t['quiet'] and t['possible']
        summary['rank>1']+=t['rank']>1
        summary['rank>4']+=t['rank']>4
        summary['affected by mate']+=t['mate']
        costs.append(t['cost'])
    print("Deepest witness categories",dict(summary))
    print("Critical opponent costs",median(costs),round(mean(costs),1),max(costs))
    records=[a['costs']['full'] for _,_,a in deep]
    times=sorted(s[3] for s in records)
    print("Deep nodes, calls, last event bounds",[sum(s[i] for s in records) for i in range(3)],
          "median and p95 seconds",round(median(times),2),round(times[int(.95*len(times))],2))


def attention(deep):
    offers=[]
    ranks=[]
    for c,rec,audit in deep:
        full=audit['full']
        offer=least_cost_reply(full)
        if offer:offers.append(offer[0])
        t,q,cost,v=price(full)
        if t>=50:
            rank=next(i for i,m in enumerate(ordinary(full),1) if price({m:full[m]},anchor=v)[0]>=50)
            ranks.append(rank)
    print("Minimum defender concession to lower the plan by 50 cp",
          {bound:sum(x<=bound for x in offers) for bound in (0,10,20,30,40,50,100,200)})
    print("Ideal ordinary replies needed for a primary witness",len(ranks),
          {k:sum(i<=k for i in ranks) for k in (1,2,4,6,8,12,16,32)})


def main():
    items,deep=all_items()
    first={c['key'] for c in audit_cases([c for c,r in items])}
    for title,section in [("Original audit",[x for x in deep if x[0]['key'] in first]),
            ("Extension",[x for x in deep if x[0]['key'] not in first]),("Combined",deep)]:
        if not section:continue
        print(title,len(section))
        if title!="Extension":audit_compare(section)
        reliability(section,100)
    for limit in (50,150):
        print("Sensitivity",limit)
        reliability(deep,limit)
    coverage(deep)
    attention(deep)
    for title,section in [("Early",[x for x in deep if len(x[0]["history"].split())<20]),
                          ("Later",[x for x in deep if len(x[0]["history"].split())>=20])]:
        if not section:continue
        print(title,len(section))
        reliability(section)
    controls(deep)
    direct_results(deep)
    trace_results(deep)


if __name__=="__main__":main()
