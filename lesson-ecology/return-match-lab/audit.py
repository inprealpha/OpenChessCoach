"""Recalculate the main comparisons from stored model results, no downloads."""
import csv,json,statistics as s,math,selection
def load(name):
 with open(name+'.json') as h:return json.load(h)
def read(name):
 with open(name+'.csv') as h:return list(csv.DictReader(h))
def shift(p,rank): return p if p<.08 or rank>3 else min(p*2,p+.2,max(.9,p))
X=load('inputs')
Y=load('maia')
assert len(X)==92 and len(Y)==828
assert all(math.isclose(sum(row.values()),1,abs_tol=1e-7) for row in Y)
print('Synthetic endgames. Mean probability of the offer under two first-move policies.')
for rt in (900,1300,1800):
 base=[];tilt=[];take={'W':[],'D':[]};flow=[]
 for x in X:
    before,after,later=[Y[x[str(rt)+'_'+str(t)]] for t in (0,1,3)]
    p=before[x['offer']]
    q=shift(p,list(before).index(x['offer'])+1)
    base.append(p);tilt.append(q)
    take[x['mode']].append(after[x['trade']])
    if x['mode']=='W': flow.append(sum(later[z] for z in x['winKPK']))
 print(rt,'base %.2f%%, adjusted %.2f%%, raised on %d of 92'%(100*s.mean(base),100*s.mean(tilt),sum(q>p for p,q in zip(base,tilt))))
 print('  model takes when trade draws %.2f%%, when required %.2f%%, converts first move after required trade %.2f%%'%(100*s.mean(take['D']),100*s.mean(take['W']),100*s.mean(flow)))
a=load('early')
for j in (0,14):
 p=a[j]['b1b8'];q=a[j+1]['d7d8']
 print('Earlier setup, two moves sampled. Route probability %.2f%% to %.2f%%'%(100*p*q,100*p*shift(q,2)))
rows=read('mid_deep')
print('Hand-authored opening prefixes, 153 positions, 123 with some structural offer')
def botok(x,t):
 return int(x['regret'+t])<=35 and abs(int(x['root'+t]))<=150
ok=[x for x in rows if all(botok(x,t) for t in ('16000','80000','320k'))]
strong=[x for x in ok if all(int(x['cost'+t])>=50 for t in ('16000','80000','320k'))]
for name,R in [('filtered by move model',rows),('engine screens',ok),('trade gap screens',strong)]:
 offers={(x['fen'],x['uci']):float(x['p']) for x in R}
 occupied={k[0] for k in offers}
 print(name,len(R),'responses',len(offers),'offers',len(occupied),'positions')
 if name!='filtered by move model':
    assert len(offers)==len(occupied)
    print('  conditional exposure mass over the 153 roots %.2f%% to %.2f%%'%(100*sum(offers.values())/153,100*sum(shift(p,1) for p in offers.values())/153))
assert len(strong)==4
print('Design sensitivity under invented probabilities. Columns give total probe count and adoption fractions.')
for n in (6,24,96):
 print(n*4,'true benefit',selection.selection(n,.65,.65),'true harm',selection.selection(n,.45,.45))
