"""Summarise cohorts and options. Save only totals and counts by opening pattern."""
from collections import Counter, defaultdict
import csv, json, sys, time
from histories import dataset
from detector import *

WINDOWS=(2,5,10,15,20,30,50,100,150)
FIELDS=['accounts','raw','after_own_first','same','take','one_take','seen_take','take_moved','take_piece','no_retake','clear_cause','seen_clear_cause','strict','seen_strict','strict_piece','seen_strict_piece','strict_moved','recent_strict','recent_seen_strict','mate','check','seen_check','only_board_check']
def represent(c,x):
    return (c.fa.before,c.fb.before,c.b[0].play,x.move)
def scanning(h, stats):
    grouped,decisions=inspect(h,stats)
    upper=min(len(h),150)
    uncertain=len(h)>150 and h[150].date[:10]==h[149].date[:10]
    active=Counter()
    thresholds={}
    selected={}
    def add(name,n):
        if n<thresholds.get(name,151): thresholds[name]=n
    add('accounts',1)
    if uncertain: add('cutoff_uncertain',150)
    for c in contrasts(grouped,active):
        a,b=c.a[0],c.b[0]
        if a.order==b.order:
            stats['revisit_same_game']+=1
            continue
        count=max(a.order,b.order)+1
        recent=recent_match(c,decisions,uncertain)
        for x in sorted(set(c.change + c.checks)):
            witness=next((v for v in c.b if x.move==v.seen and a.order!=v.order),None)
            all_labels=labels(c,x,witness is not None)
            for tag in all_labels:
                n=(max(a.order,witness.order)+1) if tag.startswith('seen_') else count
                add(tag,n)
                if recent: add('recent_'+tag,upper)
                if tag in ('take','strict','strict_piece','clear_cause','seen_strict','seen_clear_cause','seen_take','check','seen_check','only_board_check','mate'):
                    score=rank(c,x,all_labels)
                    if tag not in selected or score>selected[tag][0]: selected[tag]=(score,represent(c,x))
        if c.change: 
            if len(c.change)>1: add('multi_take',count)
            if any(v.seen for v in c.b): add('follow_available',count)
    for name,n in active.items():
        if n: add(name,upper)
    stats.update({'pair_'+k:n for k,n in active.items()})
    return thresholds,{k:v[1] for k,v in selected.items()}

def scan(name):
    started=time.process_time()
    histories,flow=dataset(name)
    print(name,flow,flush=True)
    by_count=defaultdict(Counter)
    fixed=defaultdict(Counter)
    usage=defaultdict(Counter)
    stats=Counter()
    for i,h in enumerate(histories):
        if len(h)<2: continue
        thresholds,picks=scanning(h,stats)
        for width in WINDOWS:
            if len(h)<width: break
            by_count[width].update(thresholds.keys())
            fixed[width].update(k for k,v in thresholds.items() if v<=width and k not in ('raw','after_own_first','same') and not k.startswith('recent_'))
        for flag,pick in picks.items(): usage[pick][flag]+=1
    totals=dict(flow=flow,stats=stats,available=by_count,fixed=fixed)
    with open(name+'.json','w') as f:
        json.dump(totals,f,indent=1,sort_keys=True)
    with open(name+'-options.json','w') as f:
        json.dump(sorted((list(k), {"seen_strict":v["seen_strict"]})
                         for k,v in usage.items() if v.get("seen_strict")), f, sort_keys=True)
    print(name,'patterns',len(usage),'cpu',round(time.process_time()-started,2),'stats',stats)
    for grouping,table in [('available',by_count),('fixed',fixed)]:
        print(grouping,*FIELDS)
        for width in sorted(table):
            print(width,*(table[width][k] for k in FIELDS))
    print(flush=True)
if __name__=='__main__':
    for name in sys.argv[1:] or ('mirror',): scan(name)
