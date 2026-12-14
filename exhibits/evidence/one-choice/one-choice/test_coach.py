import copy
import hashlib
import itertools
from pathlib import Path
import random
import unittest

import audit
import coach
from examples import request, fresh, packet, other
from lesson import open_lesson, respond, select, remember, window


class Policy(unittest.TestCase):
    def test_frozen(self):
        here = Path(__file__).parent
        for row in (here / "frozen.sha256").read_text().splitlines():
            digest, name = row.split()
            self.assertEqual(hashlib.sha256((here / name).read_bytes()).hexdigest(), digest)

    def test_degenerate(self):
        for k, why in [({}, "unavailable"), ({"seconds":0}, "time"), ({"mode":"stop"}, "stop")]:
            r = {"day":10, "cards":[], **k}
            for choose in [coach.baseline, coach.decide, select]:
                self.assertEqual(choose(r)["reason"], why)
                audit.check(r, choose(r))

    def test_block_and_exact(self):
        mem = dict(avoid=["a"], history=[audit.event("a", "alone", board="a")])
        r = dict(day=10, memory=mem, cards=[audit.card(),audit.card("b")])
        self.assertEqual(select(r)["id"], "b")
        self.assertIsNone(select(dict(r, goal={"topic":"a"}))["id"])
        self.assertEqual(select(dict(r, goal={"id":"a"}))["id"], "a")
        self.assertIsNone(select(dict(r, goal={"id":"a","topic":"b"}))["id"])

    def test_signed_check(self):
        mem = {"return":dict(topic="b", due=10, through=11)}
        r = dict(day=10, memory=mem, cards=[audit.card(),audit.card("b", game=None)])
        self.assertEqual(select(r)["id"], "b")
        self.assertEqual(select(dict(r,day=11))["id"], "b")
        for change in [dict(day=12), dict(goal={"topic":"a"}), dict(mode="show"), dict(seconds=25)]:
            self.assertEqual(select(dict(r, **change))["id"], "a")

    def test_reversible(self):
        h = [audit.event("b", "helped")]
        r = dict(day=10, memory={"history":h}, cards=[audit.card(),audit.card("b",try_s=70)])
        self.assertEqual(coach.decide(r)["seconds"], 70)
        self.assertEqual(select(r)["seconds"], 32)
        r["cards"][1]["try_s"] = 32
        self.assertEqual(select(r)["id"], "b")
        self.assertEqual(select(dict(r, day=9, cards=[dict(c, day=9) for c in r["cards"]]))["id"], "a")
        self.assertEqual(select(dict(r, day=17))["id"], "a")

    def test_misses(self):
        h = [audit.event("a","miss",8), audit.event("a","miss")]
        r = dict(day=10, memory={"history":h}, cards=[audit.card()])
        self.assertEqual(coach.decide(r)["action"], "show")
        self.assertEqual(select(r)["action"], "try")
        self.assertEqual(coach.decide(dict(r,mode="try"))["action"], "try")
        h[-1]["board"] = h[0]["board"]
        self.assertEqual(coach.decide(r)["action"], "try")

    def test_randomized_purity_fit_and_order(self):
        rng = random.Random(29104)
        for _ in range(2500):
            n = rng.randrange(6)
            cs = []
            for i in range(n):
                t = rng.randint(1,95)
                cs.append(audit.card(str(i), topic=rng.choice("abc"),
                    game=rng.choice(["new","new",None]), board=rng.choice("abcd"),
                    ready=rng.choice([True,True,False]), tier=rng.randint(1,2),
                    show_s=t, try_s=t+rng.randint(0,40)))
            mem = dict(history=[audit.event(rng.choice("abc"),rng.choice(
                ["miss","alone","helped","shown","declined"]),day=d,board=rng.choice("bcxyz"))
                for d in sorted(rng.choices(range(11),k=rng.randrange(9)))],
                avoid=rng.sample(list("abc"),rng.randint(0,3)))
            if rng.randrange(2):
                mem["return"] = dict(topic=rng.choice("abc"), due=9, through=rng.randint(9,11))
            if rng.randrange(2):
                mem["prefer"] = rng.choice(["try","show"])
            r = dict(day=10, cards=cs, seconds=rng.randint(0,90), memory=mem,
                mode=rng.choice(["auto","auto","show","try","stop"]),
                goal=rng.choice([{}, {}, {"id":"0"},{"topic":"b"},{"game":"new"}]))
            saved = copy.deepcopy(r)
            view = window(r)
            self.assertLessEqual(len(view["memory"]["history"]),
                                 1+len({c["board"] for c in cs})+2*len({c["topic"] for c in cs}))
            for choose in [coach.baseline, coach.decide, select]:
                answer = choose(r)
                audit.check(r, answer)
                self.assertEqual(answer, choose(dict(r,cards=list(reversed(cs)))))
                self.assertEqual(answer, choose(view))
            self.assertEqual(r,saved)
            self.assertLessEqual(select(r)["seconds"],coach.baseline(r)["seconds"])
            self.assertEqual(select(r)["action"],coach.baseline(r)["action"])


class Lesson(unittest.TestCase):
    def lesson(self, req=request, pack=packet, **changes):
        return open_lesson(req, {"one":pack}, **changes)

    def test_only_one_move(self):
        self.assertEqual(self.lesson()["order"],"A")
        self.assertEqual(self.lesson(both="CA",req=dict(request,seconds=74))["order"],"A")
        self.assertEqual(self.lesson(both="CA",req=dict(request,seconds=75))["order"],"CA")
        self.assertEqual(self.lesson(both="AC",req=dict(request,mode="show"))["order"],"")
        self.assertEqual(self.lesson(pack=dict(packet,board="bad"))["action"],"pass")
        self.assertEqual(self.lesson(pack=dict(packet,certified=False))["action"],"pass")

    def test_side_choice(self):
        r = dict(request, memory={"prefer":"show"}, seconds=35)
        shorter = dict(packet,counter_s=30)
        self.assertEqual(self.lesson(req=r,side="C")["action"],"pass")
        self.assertEqual(self.lesson(req=r,side="C",pack=shorter)["order"],"C")
        self.assertEqual(self.lesson(req=dict(r,mode="show"),side="C")["order"],"")
        self.assertEqual(self.lesson(req=dict(r,mode="stop"),side="C")["action"],"pass")
        with self.assertRaises(ValueError):
            self.lesson(side="A",both="AC")
        p = self.lesson(side="C")
        self.assertEqual(respond(p,["h5f7"])["correction"],packet["correction"])
        self.assertEqual(respond(p,["h5f7"])["observed"],{"C":"+"})

    def test_pair_matrix(self):
        entries = {"A":["g7g6","f8c5","d7d6"],"C":["h5f7","c4f7","b1c3"]}
        for order, first, second, seen in itertools.product(("AC","CA"),range(3),range(3),(True,False)):
            p = self.lesson(pack=dict(packet,answer_seen=seen),both=order)
            moves = [entries[order[0]][first], entries[order[1]][second]]
            res = respond(p,moves)
            self.assertEqual(res["correction"],packet["correction"])
            self.assertEqual(res["evidence"],"exposed" if seen else "review")
            self.assertEqual(res["needs_review"], 2 in (first,second))
            self.assertEqual(bool(res["offer"]), first==0 and second==1 and not seen)
            self.assertEqual(respond(p,moves[:1]),respond(p,[entries[order[0]][0]]))
            self.assertNotIn("observed",respond(p,moves[:1]))

    def test_exit_pause_reveal(self):
        p = self.lesson(both="AC")
        self.assertEqual(respond(p,["g7g6","stop"]),{"state":"left"})
        self.assertEqual(respond(p,["skip"]),{"state":"left"})
        self.assertEqual(respond(p,elapsed_s=58),{"state":"paused"})
        self.assertEqual(respond(p,elapsed_s=57)["state"],"paused")
        self.assertEqual(respond(p,elapsed_s=56)["state"],"ask")
        self.assertEqual(respond(p,["show"],elapsed_s=57)["state"],"feedback")
        self.assertEqual(respond(p,["show"])["observed"],{})
        self.assertIsNone(respond(p,["g7g6","show"])["offer"])
        self.assertEqual(respond(p,["g7g6","show"])["correction"],packet["correction"])

    def test_accepted_practice(self):
        p = self.lesson(both="AC")
        ans = respond(p,["g7g6","c4f7"])
        self.assertIsNone(remember(None,p,ans))
        h = remember(None,p,ans,accepted=True)
        self.assertIsNotNone(h)
        f = open_lesson(fresh,{"two":other},practice=h)
        self.assertEqual(f["order"],"C")
        self.assertIsNone(remember(h,f,respond(f,["e1e8"])))
        self.assertIsNone(remember(h,f,respond(f,["stop"])))
        def follow(req=fresh, allow=True, p=other):
            return open_lesson(req,{"two":p},practice=h if allow else None)["order"]
        self.assertEqual(follow(),"C")
        self.assertEqual(follow(allow=False),"A")
        self.assertEqual(follow(dict(fresh,day=10)),"A")
        self.assertEqual(follow(dict(fresh,day=18)),"A")
        self.assertEqual(follow(p=dict(other,answer_seen=True)),"A")
        self.assertEqual(follow(p=dict(other,counter_s=50)),"A")
        self.assertEqual(follow(dict(fresh,goal={"topic":"mate-threat"})),"A")
        ticket = {"return": dict(topic="mate-threat",due=11,through=14)}
        self.assertEqual(follow(dict(fresh,memory=ticket)),"A")

    def test_replay_is_ambiguous(self):
        for order, moves in [("AC",["g7g6","h5h3"]),("CA",["h5f7","g8f6"])]:
            feedback = respond(self.lesson(both=order),moves)
            self.assertEqual(feedback["evidence"],"exposed")
            self.assertIsNone(feedback["offer"])
        known = dict(packet,played={"A":"g8f6","C":"h5f7"})
        self.assertIsNone(respond(self.lesson(pack=known,both="CA"),["h5f7","f8c5"])["offer"])

    def test_explicit_threat_first_is_assisted(self):
        p = self.lesson(both="CA")
        ans = respond(p,["h5f7","f8c5"])
        saved = remember(None,p,ans,accepted=True)
        f = open_lesson(fresh,{"two":other},practice=saved)
        self.assertEqual(respond(f)["prompt"],other["guided_A"])
        self.assertEqual(respond(f,["h7h6"])["evidence"],"exposed")
        self.assertEqual(respond(open_lesson(fresh,{"two":other}))["prompt"],other["A"]["prompt"])
        signed = dict(fresh,memory={"return": dict(topic="mate-threat",due=11,through=14)})
        probe = open_lesson(signed,{"two":other},practice=saved)
        self.assertFalse(probe["guided"])
        self.assertFalse(probe["used"])

    def test_respond_to_repeated_misses_without_spoiling_answer(self):
        h = [audit.event("mate-threat","miss",d) for d in (8,9)]
        r = dict(request,memory={"history":h})
        self.assertEqual(self.lesson(req=r)["order"],"A")
        self.assertEqual(self.lesson(req=r,allow_flip=True)["order"],"C")
        self.assertEqual(self.lesson(req=r,allow_flip=True,pack=dict(packet,answer_seen=True))["order"],"A")


if __name__ == "__main__":
    unittest.main()
