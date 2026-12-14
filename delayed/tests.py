import math,json,gzip
import unittest
from dataclasses import replace
from pathlib import Path
import chess
from extract import state,actions,possible,unsafe_choices
from probe import YES,NO,SOURCE,DelayedPair,mates,origin
from precision import sign_p,trial_bounds,rejection,adaptive_bias
from replay import rank,fit,aggregate

def read_games():
    data=json.loads(gzip.decompress(Path("evidence.json.gz").read_bytes()))
    return data["dev"],data["test"]

def fresh():
    return DelayedPair([YES,NO],SOURCE.keys(),seed=0)

class BoardTests(unittest.TestCase):
    def test_demo_legal(self):
        self.assertEqual(mates(SOURCE,'g7g6'),['Qxh7#'])
        self.assertEqual(mates(SOURCE,'h7h6'),[])
        self.assertEqual(YES.polarity(),True)
        self.assertEqual(NO.polarity(),False)
        self.assertEqual(mates(YES,'g1h1'),['Qh2#'])
        self.assertEqual(mates(YES,'d2f3'),[])
        self.assertEqual(mates(YES,'g2f3'),[])
        self.assertEqual(mates(NO,'g4f5'),['Rxd1#'])
        self.assertEqual(mates(NO,'f1d3'),[])
        self.assertEqual(mates(NO,'d1d8'),[])
    def test_all_legal_replies(self):
        for p in (SOURCE,YES,NO):
            b=p.board()
            before=b.fen()
            self.assertEqual(unsafe_choices(b),{m.uci():bool(mates(p,m.uci())) for m in b.legal_moves})
            self.assertEqual(b.fen(),before)
    def test_transpositions(self):
        a=chess.Board(); b=chess.Board()
        for move in ['Nf3','Nf6','Nc3','Nc6']: a.push_san(move)
        for move in ['Nc3','Nc6','Nf3','Nf6']: b.push_san(move)
        b.halfmove_clock=1
        self.assertEqual(state(a),state(b))
        b.castling_rights=0
        self.assertNotEqual(state(a),state(b))
        c=chess.Board()
        for move in ['e4','a6','e5','d5']: c.push_san(move)
        d=c.copy();d.ep_square=None
        self.assertNotEqual(state(c),state(d))
    def test_ambiguous_class_abstains(self):
        b=YES.board()
        cand=[{'uci':'d2f3','score':{'cp':100}},{'uci':'g1h1','score':{'cp':60}}]
        direction=possible(b,b.peek().to_square,cand)[0]['direction']
        self.assertIsNone(direction[0])
        cand[1]['score']['cp']=59
        direction=possible(b,b.peek().to_square,cand)[0]['direction']
        self.assertEqual(direction[0],1)
    def test_no_material_capture_for_ep(self):
        c=chess.Board()
        for move in ['e4','a6','e5','d5']: c.push_san(move)
        self.assertFalse(actions(c,c.parse_uci('e5d6'),None)[2])

class LedgerTests(unittest.TestCase):
    def test_origins(self):
        self.assertEqual(origin(0,0),'starter without history')
        self.assertEqual(origin(1,1),'single observation')
        self.assertEqual(origin(5,1),'single observation')
        self.assertEqual(origin(5,2),'repeated observation')
        self.assertEqual(origin(5,0),'no observed miss')
    def test_windows(self):
        d=fresh()
        self.assertIsNone(d.offer(166))
        self.assertEqual(d.report(167)['status'],'pending')
        self.assertEqual(d.report(168)['status'],'due')
        self.assertEqual(d.report(264)['status'],'expired')
        self.assertEqual(d.report(264)['unobserved'],2)
        self.assertIsNone(d.report(264)['pair_pass'])
    def test_delayed_pair(self):
        d=fresh()
        for j in range(2):
            item=d.offer(168)
            self.assertEqual(set(item),{'before','last','question'})
            with self.assertRaises(ValueError): d.offer(168)
            d.commit(168,'d2f3' if item['last']=='e5f3' else 'd1d8')
            with self.assertRaises(ValueError): d.commit(168,'d2f3')
            if j==0: self.assertNotIn('details',d.report(168))
        self.assertEqual(d.report(168)['pair_pass'],1)
        self.assertIsNone(d.offer(169))
    def test_no_automatic_recap(self):
        d=fresh()
        for j in range(2):
            p=d.offer(180)
            d.commit(180,'g2f3' if p['last']=='e5f3' else 'g4f5')
        self.assertEqual(d.report(180)['survived'],1)
        self.assertEqual(d.report(180)['pair_pass'],0)
    def test_exclusions(self):
        for kwargs in [dict(hint=True),dict(recognized=True),{}]:
            d=fresh()
            d.offer(170); d.commit(170,**kwargs)
            p=d.offer(170); d.commit(170,'g2f3' if p['last']=='e5f3' else 'f1d3')
            self.assertIsNone(d.report(170)['pair_pass'])
            self.assertEqual(d.report(170)['valid'],1)
    def test_intervening_practice(self):
        d=fresh()
        d.exposure(80)
        for _ in range(2):
            p=d.offer(170)
            d.commit(170,'g2f3' if p['last']=='e5f3' else 'f1d3')
        self.assertEqual(d.report(170)['valid'],2)
        self.assertIsNone(d.report(170)['pair_pass'])
    def test_provenance_guard(self):
        clone=replace(YES,source='D',lineage='D')
        for item in [clone,replace(NO,source=YES.source),replace(NO,lineage=YES.lineage)]:
            with self.assertRaises(ValueError): DelayedPair([YES,item],set(),0)
        with self.assertRaises(ValueError): DelayedPair([NO,YES],clone.keys(),0)
        with self.assertRaises(ValueError): DelayedPair([NO,YES],{('state',state(YES.board().mirror()))},0)
        with self.assertRaises(ValueError): DelayedPair([NO,YES],{('lineage',YES.lineage)},0)
    def test_late_response(self):
        d=fresh()
        d.offer(263)
        d.commit(264,'d2f3')
        self.assertEqual(d.report(264)['valid'],0)
        self.assertIsNone(d.offer(265))

class RandomizationTests(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(sign_p(5,0),.0625)
        self.assertEqual(sign_p(6,0),.03125)
        for n in range(19):
            null=sum(math.comb(n,w)*int(sign_p(w,n-w)<=.05) for w in range(n+1))/2**n
            self.assertLessEqual(null,.05)
        self.assertLess(rejection(12,.45,.45),.05)
        self.assertAlmostEqual(adaptive_bias()['apparent_gain'],.384)
    def test_bounds(self):
        self.assertEqual(trial_bounds([])['bounds'],None)
        self.assertEqual(trial_bounds([(1,0)]*6+[(None,1)]*2)['bounds'],(.5,.75))
        self.assertEqual(trial_bounds([(1,0)]*6+[(None,1)]*2)['worst_p'],.2890625)

class ReplayTests(unittest.TestCase):
    def test_history_mask(self):
        dev,test=read_games()
        prior=fit(dev)
        self.assertEqual(prior['order'][0],2)
        for games in test:
            self.assertEqual(set(rank([],prior)[0].values()),{2})
            g=games[4]
            # Results with just game 5 may not use earlier hidden game states.
            altered=dict(g,rows=[dict(x,fresh=not x['fresh']) for x in g['rows']])
            self.assertEqual(rank([g],prior),rank([altered],prior))
    def test_heldout_window(self):
        dev,test=read_games()
        prior=fit(dev)
        self.assertEqual([sum(aggregate(gs[5:10],rank(gs[5-n:5],prior)[0]['shrink'])['misses']>0 for gs in test) for n in (0,1,5)],[23,22,21])
    def test_legal_outcomes(self):
        cases=[x for gs in read_games()[1] for g in gs[5:10] for x in g['rows'] if x['fresh'] and x['mate']]
        self.assertEqual((len(cases),sum(x['allowed'] for x in cases),sum(x['punished'] for x in cases)),(218,12,10))

if __name__=='__main__': unittest.main()
