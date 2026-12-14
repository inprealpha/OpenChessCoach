"""A small offline delayed-assessment prototype. Clock units are hours from teaching.

This is a scoring reference for one lesson, not an efficacy estimator. These
three demonstration positions come from three different development games.
"""
from dataclasses import dataclass
from random import Random
import json
import chess
from extract import state,unsafe_choices

@dataclass(frozen=True)
class Position:
    source: str
    lineage: str
    before: str
    last: str

    def board(self):
        board=chess.Board(self.before)
        if not board.is_valid(): raise ValueError('Invalid setup')
        board.push_uci(self.last)
        return board

    def keys(self):
        b=self.board()
        return {('state',state(b)),('state',state(b.mirror())),('game',self.source),('lineage',self.lineage)}

    def polarity(self):
        """Do all immediate-mate-avoiding choices either recapture or avoid recapturing?"""
        b=self.board()
        last=b.peek()
        prev=chess.Board(self.before)
        if not prev.is_capture(last): return None
        danger=unsafe_choices(b)
        recaps={m.uci() for m in b.legal_moves if b.is_capture(m) and m.to_square==last.to_square}
        if not recaps or len(recaps)==len(danger) or len(set(danger.values()))!=2: return None
        safe={uci in recaps for uci,loses in danger.items() if not loses}
        return safe.pop() if len(safe)==1 else None

SOURCE=Position('A','queen-h7','r1bq1rk1/p1p1nppp/1pn1p3/2bpP1N1/8/3B4/PPPPQPPP/RNB2RK1 w - - 2 8','e2h5')
YES=Position('B','queen-h2','rn3rk1/ppq2pbp/2p3p1/3pn3/2P5/1P2PB1P/PBQN1PP1/R4RK1 b - - 1 13','e5f3')
NO=Position('C','rook-d1','3rr3/pppbk3/2p2p2/5P1p/4N1P1/4bP1P/PPP5/1K1R1B1R b - - 4 16','d7f5')

def mates(position,choice):
    b=position.board()
    b.push_uci(choice)
    return [b.san(m) for m in b.legal_moves if b.san(m).endswith('#')]

def origin(games,missed_in_distinct_games):
    if not 0<=missed_in_distinct_games<=games: raise ValueError
    if games==0: return 'starter without history'
    if missed_in_distinct_games==0: return 'no observed miss'
    if missed_in_distinct_games==1: return 'single observation'
    return 'repeated observation'

class DelayedPair:
    start,end=7*24,11*24
    def __init__(self,items,exposed,seed):
        self.items=list(items)
        if len(self.items)!=2 or {p.polarity() for p in self.items}!={False,True}:
            raise ValueError('Require opposite directions')
        self.known=set(exposed)
        for p in self.items:
            if self.known & p.keys(): raise ValueError('Seen position, game, or variant')
            self.known.update(p.keys())
        Random(seed).shuffle(self.items)
        self.next=0
        self.outcomes=[]
        self.opened=None
        self.last=0
        self.new_exposure=False
        self.conflicts=set()

    def _clock(self,h):
        if h<self.last: raise ValueError('Clock moved backwards')
        self.last=h

    def exposure(self,h,keys=()):
        """Record intervening topic practice or an item seen outside this quiz."""
        self._clock(h)
        self.new_exposure=True
        self.conflicts.update(keys)

    def offer(self,h):
        self._clock(h)
        if h<self.start or h>=self.end or self.next==2: return None
        if self.opened is not None: raise ValueError('Already offered')
        p=self.items[self.next]
        self.opened=h
        # No topic label, arrows, engine line, action list, or answer.
        return {'before':p.before,'last':p.last,'question':'What would you play?'}

    def commit(self,h,uci=None,hint=False,recognized=False):
        self._clock(h)
        if self.opened is None: raise ValueError('No offer')
        p=self.items[self.next]
        exclude='late' if h>=self.end else 'recognized' if recognized or self.conflicts & p.keys() else 'hint' if hint else 'skip' if uci is None else None
        replies=None if exclude else mates(p,uci)
        self.outcomes.append(dict(source=p.source,offered=self.opened,committed=h,
                          excludes=exclude,choice=uci,survived=None if exclude else not replies,
                          mating_replies=replies))
        self.next+=1
        self.opened=None

    def report(self,h):
        self._clock(h)
        if self.next<2 and h<self.end:
            return {'status':'pending' if h<self.start else 'due','reserved':2,'submitted':self.next}
        valid=[x['survived'] for x in self.outcomes if x['survived'] is not None]
        result=int(all(valid)) if len(valid)==2 and not self.new_exposure else None
        return dict(status='completed' if self.next==2 else 'expired',reserved=2,
                    valid=len(valid),survived=sum(valid),unobserved=2-len(valid),
                    intervening_practice=self.new_exposure,pair_pass=result,details=self.outcomes)

if __name__=='__main__':
    demo=DelayedPair([YES,NO],SOURCE.keys(),seed=0)
    log={'origin':[origin(0,0),origin(1,1),origin(5,2)],
         'source_mates':mates(SOURCE,'g7g6'),'source_alternative':mates(SOURCE,'h7h6'),
         'day2':demo.report(48)}
    for _ in range(2):
        item=demo.offer(168)
        demo.commit(168,{'e5f3':'d2f3','d7f5':'g4f5'}[item['last']])
    log['scripted_day7']=demo.report(168)
    print(json.dumps(log,indent=2))
