from math import log
import json,statistics as st,csv
def estimate(p,rank):
    if p<.08 or rank>3: return p
    return min(2*p,p+.2,max(.9,p))
def kld(p,q):
    return 0 if p==q else q*log(q/p)+(1-q)*log((1-q)/(1-p))
F=json.load(open("inputs.json"))
Y=json.load(open("maia.json"))
out=[]
for x in F:
 for rating in (900,1300,1800):
    a,b,k=[Y[x[str(rating)+'_'+str(t)]] for t in (0,1,3)]
    p=a[x['offer']];rank=list(a).index(x['offer'])+1
    q=estimate(p,rank)
    t=b[x['trade']]
    w=sum(b[m] for m in x['wins'])
    f=sum(k[m] for m in x['winKPK']) if x['mode']=='W' else None
    out.append(dict(id=x["id"],type=x["mode"],rating=rating,fen=x["pre"],offer=x["offer"],take=x["trade"],p=p,rank=rank,q=q,kl=kld(p,q),takeP=t,winP=w,execP=f))
with open('effects.csv','w') as f:
 writer=csv.DictWriter(f,list(out[0]))
 writer.writeheader();writer.writerows(out)
for rating in (900,1300,1800):
 for m in ['*','D','W']:
    x=[j for j in out if j['rating']==rating and (j['type']==m or m=='*')]
    print(rating,m,len(x),{k:round(st.mean(y[k] for y in x if y[k] is not None),4) for k in ['p','q','kl','takeP','winP','execP'] if k!='execP' or m=='W'},'boosted',sum(i['q']>i['p'] for i in x),'low',sum(i['p']<.08 or i['rank']>3 for i in x),'median',round(st.median(i['p'] for i in x),4),'maximum KL',round(max(i['kl'] for i in x),4))
for j in out:
 if j['rating']==1300:
    print('%s%4d \t %s \t p%.3f #%-2d q%.3f take%.3f win%.3f exec%.3f'%(j['type'],j['id'],j['offer'],j['p'],j['rank'],j['q'],j['takeP'],j['winP'],j['execP'] or 0))
