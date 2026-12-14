import json,sys
from pairfinder import *
def pos(x,mode='D',old=None):
    return board(*map(c.parse_square, [x['wk'+mode],x['p'],x['bk'],x['wr'],old or x['br']]),W if old is None else BL)
def mm(x,mode):
    b=pos(x,mode)
    return [b.san(c.Move.from_uci(k)) for k in x['w'+mode.lower()]]
def display(i,x):
    print(i,*[x[k] for k in ['wkD','wkW','p','bk','wr','br','pre']],mm(x,'D'),mm(x,'W'))
