"""Exact finite-sample behavior of a prospective blocked, wait-list trial.

One learner, k nonoverlapping matched pairs of short lesson topics. Randomize
which topic is taught first. Score each topic on two uncued held-out decisions:
one call for the move and a second that penalizes the same reflex. Both must
pass to score one point. These numbers are design calculations, not results.
"""
from functools import lru_cache
from itertools import product
from math import comb, fsum
import json

@lru_cache(None)
def sign_p(w,l):
    """Two-sided label-swap test for the sharp null of no assignment effects."""
    if min(w,l)<0: raise ValueError
    n=w+l
    return min(1.0, 2*sum(comb(n,j) for j in range(min(w,l)+1)) / (2**n))

def trial_bounds(pairs):
    """Worst-case result over binary completions. None means no valid response."""
    observed={(0,0)}
    for t,c in pairs:
        if t not in (None,0,1) or c not in (None,0,1): raise ValueError
        a=(0,1) if t is None else (t,)
        b=(0,1) if c is None else (c,)
        observed={(w+(v>z),l+(v<z)) for v,z in product(a,b) for w,l in observed}
    if not pairs: return {'n':0,'bounds':None,'worst_p':None}
    d=[(w-l)/len(pairs) for w,l in observed]
    return dict(n=len(pairs),bounds=(min(d),max(d)),worst_p=max(sign_p(*x) for x in observed))

def rejection(k,trained,waiting):
    """Exact model power at a FIXED k. Independent topic pass draws assumed only here."""
    pw,pl=trained*(1-waiting),(1-trained)*waiting
    pt=1-pw-pl
    terms=[]
    for w in range(k+1):
        for l in range(k-w+1):
            if sign_p(w,l)<=.05:
                terms.append(comb(k,w)*comb(k-w,l)*pw**w*pl**l*pt**(k-w-l))
    return fsum(terms)

def adaptive_bias(p=.60,m=3,k=1):
    """Expected before/after difference under no change, selecting worst of m topics."""
    # E[min(X1,...,Xm)]=sum_{i=1..k}Pr(X1>=i)^m
    raw=fsum(fsum(comb(k,j)*p**j*(1-p)**(k-j) for j in range(i,k+1))**m for i in range(1,k+1))/k
    return dict(p=p,topics=m,prior_per_topic=k,before=raw,after=p,apparent_gain=p-raw)

if __name__=='__main__':
    res=dict(null_and_power=[dict(pairs=k,min_p=sign_p(k,0),null=rejection(k,.45,.45),alternative=rejection(k,.65,.45)) for k in [1,3,5,6,8,12,24,48,96,108,120]],
             missing=trial_bounds([(1,0)]*6+[(None,1)]*2),
             bias=[adaptive_bias(k=k) for k in [1,2,5]],
             all_pass_bound={k:(.025)**(1/k) for k in [1,2,3,5,10]})
    print(json.dumps(res,indent=2))
