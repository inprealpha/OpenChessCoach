"""Select exactly one interruption using earlier player histories, then score on later games."""
import json,os,gzip,time,collections,statistics,math,sys
from collections import Counter,defaultdict
import corpus
from siblings import board,uci
from challenge import pressure,after
import chess
def catalog(file='catalog.json'):
    items=json.load(open(file))
    for i,r in enumerate(items):
        r.update(i=i,line=tuple(r['line']),signature=tuple(r['signature']))
    return items
def identity(line):
    return board(line)._transposition_key()
def ix_catalog(items):
    parents=defaultdict(list); keys=set()
    for r in items:
        line=r['line']; parents[line[:-1]].append(r)
        keys.add(identity(line))
        keys.update(identity(line[:-1]+(g,)) for g in r['control'])
    return parents,keys
def prior_observations(rows,ids,c,parents):
    observations=defaultdict(list)
    for g in ids:
        san=rows[g][-1]
        for i in range(2+c,min(len(san),11),2):
            parent=tuple(san[:i-1])
            if parent in parents:
                observations[parent].append((san[i-1],uci(parent+(san[i-1],),san[i])))
    return observations
def choices(rows,ids,c,parents):
    past=prior_observations(rows,ids,c,parents)
    rating=rows[ids[-1]][2][c]
    out=[]
    for parent,obs in past.items():
        if len(obs)<2:continue
        for r in parents[parent]:
            line=r['line'];x=line[-1];m=r['m']
            matched=Counter(s for s,a in obs if a==m)
            count=sum(matched.values())
            if count<2:continue
            controls=[s for s in matched if s in r['control']]
            if not controls:continue
            control=max(controls,key=lambda s:(matched[s],r['rates'].get(s,[0,0])[1],s))
            n=len(obs)
            exact=[a for s,a in obs if s==x]
            s_rate=r['n']/r['parent_n']
            q=(r['hits']+.5)/(r['n']+1)
            o=(r['answer_hits']+1)/(r['hits']+2)
            expected=sum(num/den for ss,a in obs for num,den in [r['rates'].get(ss,[0,1])])
            ratio=(count+1)/(expected+1)
            adjusted=q*ratio/(1-q+q*ratio)
            pm=(matched[x]+3*adjusted)/(len(exact)+3)
            out.append(dict(index=r['i'],count=count,anchor=control,anchor_n=matched[control],n=n,exact=exact,rating=rating,
                           control_seen=[a for s,a in obs if s==control],ratio=ratio,emp_s=s_rate,emp_m=q,emp_p=o,pm=pm,
                           severe=r['loss'],exposure=n*s_rate,plain=n*s_rate*q*o,personal=n*s_rate*pm*o))
    return out
def collect(rows,ids,c,keys):
    out=defaultdict(list)
    for j,g in enumerate(ids,1):
        san=rows[g][-1]
        seen=set()
        for i in range(2+c,len(san),2):
            line=tuple(san[:i])
            key=identity(line)
            if key not in keys or key in seen:continue
            seen.add(key)
            a=uci(line,san[i])
            p=uci(line+(san[i],),san[i+1]) if i+1<len(san) else None
            out[key].append((j,a,p))
    return out
def score(rows,co,items):
    parents,keys=ix_catalog(items)
    data=[];total=0
    for (pid,c),(ids,fut) in co.items():
        opts=choices(rows,ids,c,parents)
        if not opts:continue
        total+=len(opts)
        # Predictions are frozen with information no later than the history cutoff.
        moves=collect(rows,fut,c,keys)
        for opt in opts:
            r=items[opt['index']]
            line=r['line'];a=opt['anchor']
            opt.update(target=moves.get(identity(line),[]),control=moves.get(identity(line[:-1]+(a,)),[]))
        data.append((pid,c,opts))
    print('available sides',len(co),'eligible',len(data),'people',len({p for p,c,opts in data}),'options',total,flush=True)
    return data
def filename(tag,train,slow=False):
    return f"pred-{tag}-{train}{'-slow' if slow else ''}.gz"
def save(tag,train,slow,data):
    with gzip.open(filename(tag,train,slow),'wt',compresslevel=1) as f:json.dump(data,f,separators=(',',':'))
def load_predictions(tag='jan',train=15,slow=False):
    with gzip.open(filename(tag,train,slow),'rt') as f:return json.load(f)
def available(tag):
    corpus.CACHE='rows.gz' if tag=='jan' else tag+'.gz'
    return corpus.load()
def sample(rows,tag,train=15,slow=False,test=10):
    month={'jan':'01','mar':'03','apr':'04','may':'05','jun':'06'}[tag]
    return corpus.cohorts(rows,train=train,test=test,anchor=f'2013.{month}.16',speed=180 if slow else 0)
def policy_key(opt,r,rule):
    if rule=='repeat':return (len(opt['exact']),r['n'],-r['i'])
    if rule=='swing':return (r['loss'],r['n'],-r['i'])
    if rule=='population':return (r['n'],-r['i'])
    if rule=='latest mistake':return (int(bool(opt['exact']) and opt['exact'][-1]==r['m']),opt['exposure'],-r['i'])
    return (opt[rule],r['n'],-r['i'])
def selected(data,items,rule='personal',condition=lambda o,r:True):
    out=[]
    for p,c,opts in data:
        good=[o for o in opts if condition(o,items[o['index']])]
        if not good:continue
        choice=max(good,key=lambda o:policy_key(o,items[o['index']],rule))
        out.append((p,c,choice,items[choice['index']]))
    return out
def metrics(o,r):
    f=o['target'];g=o['control'];m=r['m']
    plays=[row for row in f if row[1]==m]
    reply=[row for row in plays if row[2]==r['answer'][0]]
    return dict(first=int(bool(f) and f[0][0]==1),five=int(bool(f) and f[0][0]<=5),ten=int(bool(f)),
        plays=int(bool(plays)),replies=int(bool(reply)),first_play=int(bool(f) and f[0][1]==m),occurrences=len(f),
        choices=len(plays),answered=len(reply),anchor=int(bool(g)),retained=int(any(row[1]==m for row in g)),
        unseen=int(not o['exact']),attack=int(r['signature'][0]=='attack'),history=int(m in o['exact']))
def summary(s):
    counts=Counter()
    for p,c,o,r in s:counts.update(metrics(o,r))
    return dict(n=len(s),persons=len({p for p,c,o,r in s}),**counts)
RULES=['swing','population','repeat','exposure','plain','personal','latest mistake']
def output(data,items,rules=RULES):
    for rule in rules:
        s=selected(data,items,rule)
        print(rule,summary(s))
    s=selected(data,items)
    for label,cond in [('attack',lambda o,r:r['signature'][0]=='attack'),('capture',lambda o,r:r['signature'][0]=='capture'),
        ('miss',lambda o,r:r['m'] in o['exact']),('different',lambda o,r:o['exact'] and r['m'] not in o['exact']),('novel',lambda o,r:not o['exact'])]:
        print(label,summary([(p,c,o,r) for p,c,o,r in s if cond(o,r)]))
    groups=defaultdict(list)
    for p,c,o,r in s:groups[r['i']].append((p,c,o,r))
    for i,group in sorted(groups.items(),key=lambda x:-len(x[1]))[:18]:
        r=items[i];z=summary(group)
        print(r['i'],' '.join(r['line']),r['m'],r['answer'][0],r['loss'],*[z[k] for k in ('n','ten','plays','replies','history')])
def main():
    items=catalog(); tag=sys.argv[1]; train=int(sys.argv[2]); slow='--slow' in sys.argv
    if '--make' in sys.argv:
        rows=available(tag)
        co=sample(rows,tag,train,slow)
        data=score(rows,co,items)
        save(tag,train,slow,data)
    else:data=load_predictions(tag,train,slow)
    output(data,items)
if __name__=='__main__':main()
