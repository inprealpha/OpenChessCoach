"""Exact reference calculation, with explicitly hypothetical probabilities.
No player observations, sampling or model outputs are used in this sensitivity check."""
import math,csv

def binom(n,p):
 return [math.comb(n,i)*p**i*(1-p)**(n-i) for i in range(n+1)]
def diff(n,p1,p0):
 y=binom(n,p1);x=binom(n,p0)
 return [sum(y[i]*x[i-d] for i in range(n+1) if 0<=i-d<=n) for d in range(-n,n+1)]
def selection(n,p1,p2,p0=.55):
 a=diff(n,p1,p0);b=diff(n,p2,p0)
 guard=naive=0.0
 threshold=math.ceil(1.645*math.sqrt(n))
 for i,x in enumerate(a):
    for j,y in enumerate(b):
        d=i+j-2*n
        naive+=x*y*(1 if d>0 else .5 if d==0 else 0)
        guard+=x*y*(i>=n and j>=n and d>=threshold)
 return naive,guard,threshold
def run():
 out=[]
 for n in (3,6,12,24,48,96):
   for name,p1,p2 in [('neutral',.55,.55),('broad benefit',.65,.65),('broad harm',.45,.45),('habit',.75,.35),('lopsided',.75,.45)]:
     naive,guard,threshold=selection(n,p1,p2)
     immediate=selection(n,.85,.85,.60)[0]
     lift=(p1+p2)/2-.55
     out.append(dict(world=name,outcomes=4*n,control=.55,positive=p1,negative=p2,needed=threshold,immediateChoice=immediate,delayedChoice=naive,guardedChoice=guard,naiveLift=naive*lift,guardedLift=guard*lift))
 with open('selection.csv','w') as f:
    w=csv.DictWriter(f,list(out[0]));w.writeheader();w.writerows(out)
 for x in out:
    if x['outcomes'] in (24,96,384):print(x['world'],x['outcomes'],'immediate',round(x['immediateChoice'],4),'fresh',round(x['delayedChoice'],4),'guard',round(x['guardedChoice'],4),'lift',round(x['guardedLift'],4))
if __name__=='__main__':run()
