"""Inspect how much coverage a simple single-opponent-deviation intervention might get."""
from corpus import *
from collections import defaultdict,Counter
from functools import lru_cache
import chess
@lru_cache(maxsize=32000)
def board(line):
    if not line:return chess.Board()
    b=board(line[:-1]).copy(stack=False)
    b.push_san(line[-1])
    return b
def uci(line,san):
    return board(line).parse_san(san).uci()
def prefix_counts(rows,cut='2013.01.15'):
    seen=Counter()
    for date,_,__,___,____,moves in rows:
        if date>=cut:break
        for n in range(1,len(moves)+1):
            seen[tuple(moves[:n])]+=1
    children=defaultdict(Counter)
    for line,num in seen.items():
        if num>=3:children[line[:-1]][line[-1]]=num
    return seen,children
def pairs(rows,co,seen,children,min_freq=5,minimum=2):
    output={}
    for (p,c),(hist,_) in co.items():
        # repeated UCI after exact own line through previous own move 
        usual = defaultdict(lambda:defaultdict(Counter))
        for g in hist:
            game=rows[g][-1]
            for i in range(2+c,len(game),2):
                if i>10: break
                parent=tuple(game[:i-1]); opp=game[i-1]
                if len(children.get(parent,()))<2:continue
                move=uci(parent+(opp,),game[i])
                usual[parent][move][opp]+=1
        choices=[]
        for parent,moves in usual.items():
            for move,replies in moves.items():
                if sum(replies.values())<minimum:continue
                for opp,num in children[parent].items():
                    if num<min_freq or sum(replies.values())<=replies[opp]:continue
                    target=parent+(opp,)
                    b=board(target)
                    if not b.is_legal(chess.Move.from_uci(move)):continue
                    choices.append((target,move,tuple(sorted((alt,n) for alt,n in replies.items() if alt!=opp)),replies[opp],seen[parent],num))
        output[p,c] = choices
    return output
def count(rows,co,candidates):
    x=Counter((line,m) for lis in candidates.values() for line,m,*_ in lis)
    print('candidate player-sides',sum(bool(v) for v in candidates.values()),'pairs',len(x),'total',sum(x.values()))
    for support in (1,2,3,5,10,20):
        print('min support',support,'pairs',sum(i>=support for i in x.values()),'total',sum(i for i in x.values() if i>=support),'coverage', sum(any(x[line,m]>=support for line,m,*_ in v) for v in candidates.values()))
    print('examples')
    for (line,m),k in x.most_common(20):
        print(k,' '.join(line),m)
if __name__=='__main__':
    rows=load()
    co=cohorts(rows)
    seen,children=prefix_counts(rows)
    print('prefix counts',len(seen),len(children))
    for freq in (5,10,25):
        out=pairs(rows,co,seen,children,min_freq=freq,minimum=2)
        count(rows,co,out)
