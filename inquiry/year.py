"""Synthetic N-of-1 experiment. Run python year.py or add --trace.

Simulations below describe hypothetical learners, not chess-engine results or
evidence of human learning. They never call a language model or send data.
"""
import sys


def no_remote(name, args):
    if name.startswith(("socket.", "subprocess.", "os.system", "os.exec", "os.spawn")):
        raise RuntimeError("network and process calls forbidden during the experiment")


if __name__ == "__main__":
    sys.addaudithook(no_remote)  # Smoke test for accidental network and process use.
import argparse
from dataclasses import dataclass
from functools import lru_cache
import json
from math import comb
from random import Random
from frame_tools import deck, name, require, run_steps, self_check


@dataclass(frozen=True)
class World:
    label: str
    hidden: float = .30
    visible: float = .80
    cue: float = .45
    game: float = .90
    cue_safe: float = .86
    game_safe: float = .90
    cue_return: float = .95
    game_return: float = .95
    mode: str = ""


WORLDS = [
    World("large"),
    World("modest", cue=.56, game=.68, game_safe=.86),
    World("no added effect", cue=.57, game=.57, game_safe=.86),
    World("false alarms", game_safe=.42),
    World("many misses", game_return=.60),
    World("late reversal", mode="drift"),
    World("durable after once", mode="carry"),
    World("missed responder", hidden=.55, visible=.55),
    World("full null", hidden=.55, visible=.55, cue=.57, game=.57, game_safe=.86),
]


@lru_cache(maxsize=None)
def one_sided(wins, other):
    """Exact upper tail. Both arms of a complete randomization have size 20."""
    total = wins + other
    return sum(comb(total, x) * comb(40 - total, 20 - x)
               for x in range(wins, min(20, total) + 1)) / comb(40, 20)


def allocation(rng):
    choices = [True] * 20 + [False] * 20
    rng.shuffle(choices)
    return choices


def qualifies(screen):
    h, v, fh, fv = screen
    return v - h >= 4 and one_sided(v, h) <= .10 and abs(fh - fv) <= 5


@dataclass
class Scores:
    n: int = 0
    returned: int = 0
    danger: int = 0
    safe: int = 0
    both: int = 0
    recent_n: int = 0
    recent_both: int = 0

    def observe(self, present, danger, safe, recent):
        self.n += 1
        self.returned += present
        self.danger += present and danger
        self.safe += present and safe
        self.both += present and danger and safe
        self.recent_n += recent
        self.recent_both += recent and present and danger and safe


def acceptable(c, g):
    """Product safeguards for a reversible choice, not universal cutoffs."""
    return (g.n == c.n == 20
            and g.both - c.both >= 3 and one_sided(g.both, c.both) <= .05
            and g.safe >= c.safe - 2
            and g.returned >= c.returned - 3 and min(g.returned, c.returned) >= 15
            and g.both > c.both + (c.n - c.returned)
            and min(g.recent_n, c.recent_n) > 0
            and g.recent_both * c.recent_n >= c.recent_both * g.recent_n)


def pooled_and_split_loss(w, screen):
    """Expected Brier loss on an independent, balanced history pair."""
    h, v = screen[:2]
    prior = (h + v + 1) / 42
    def loss(predicted, actual):
        return actual * (1 - predicted) ** 2 + (1 - actual) * predicted ** 2
    return ((loss(prior, w.hidden) + loss(prior, w.visible)) / 2,
            (loss((h + 1) / 22, w.hidden) + loss((v + 1) / 22, w.visible)) / 2)


def synthetic_year(world, seed, trace=None):
    """Couple both policies using the same simulation draws. Unused probes stay hidden."""
    rng = Random(seed)
    screen = [0] * 4
    for foil in range(2):
        for idx, hidden in enumerate(allocation(rng)):
            p = .86 if foil else (world.hidden if hidden else world.visible)
            success = rng.random() < p
            screen[2 * foil + int(not hidden)] += success
            if trace and trace.screen_first:
                trace.probe(idx, not foil, hidden, success)
    passed = qualifies(screen)
    if trace and not trace.screen_first:
        # Preserve common random numbers for comparing protocols. Discard unused outcomes.
        passed, screen = True, None
    if trace:
        trace.report(screen, passed)
    cue, game = Scores(), Scores()
    first_game_done = False
    for t, use_game in enumerate(allocation(rng)):
        p = world.game if use_game else world.cue
        if world.mode == "drift" and t >= 20 and use_game:
            p = .30
        if world.mode == "carry" and first_game_done:
            p = world.game
        present = rng.random() < (world.game_return if use_game else world.cue_return)
        d = rng.random() < p
        safe = rng.random() < (world.game_safe if use_game else world.cue_safe)
        (game if use_game else cue).observe(present, d, safe, t >= 20)
        first_game_done |= use_game
        if trace and passed:
            trace.lesson(t, use_game, present, d, safe)
    return screen, passed, cue, game


class Demo:
    """Replay the 52-week calendar on verified legal boards, with synthetic actions."""
    def __init__(self, exercises, seed, verbose=False, screen_first=False):
        self.screen_first = screen_first
        self.rng = Random(61411 + seed)
        self.piles = {(axis, live): [e for e in exercises if e.axis == axis and e.live == live]
                      for axis in (False, True) for live in (False, True)}
        for pile in self.piles.values():
            self.rng.shuffle(pile)
        self.training = allocation(self.rng)
        self.probes = [[] for _ in range(10)]
        self.verbose = verbose
        self.used = 0

    def draw(self, axis, live):
        self.used += 1
        return self.piles[axis, live].pop()

    def act(self, e, hidden, correct):
        c = e.clips[int(not hidden)]
        choices = [e.quiet, e.grab]
        self.rng.shuffle(choices)
        chosen = next(m for m in choices if (m == e.correct) == correct)
        require(chosen in c.after.legal_moves, "illegal simulated action")
        return f"{c.last.uci()} → {c.after.san(chosen)}" + (" ✓" if correct else " ×")

    def probe(self, idx, live, hidden, correct):
        e = self.draw(False, live)
        self.probes[idx // 4].append(self.act(e, hidden, correct))

    def report(self, screen, passed):
        print("Week 01  A player's observation suggests testing move history.")
        if not self.screen_first:
            print("Direct policy. No mechanism screen. Ten rest weeks are spread through the year.")
            return
        for w, probes in enumerate(self.probes, 2):
            self.rng.shuffle(probes)
            if self.verbose or w in (2, 11):
                print(f"Week {w:02}  " + " | ".join(probes))
        print("Screen, /20 each   newly opened, already open, two foil histories", screen)
        print("Screen decision   ", "test the game" if passed else "stay with cue")

    def lesson(self, t, use_game, present, danger, safe):
        e = self.draw(False, self.training[t])
        if use_game:
            # Demonstrate perfect practice. This score never enters the decision.
            response = {"from": name(e.clips[0].last.from_square) if e.live else "pass",
                        "trace": "".join(name(s) for s in e.witness), "move": e.correct.uci()}
            result = run_steps(e, response, 1000 + t)
            require(all(r[-1] for r in result if r[0] != "show"), "lesson failed")
            mode = "rewind " + response["from"]
        else:
            self.act(e, True, True)
            mode = "brief cue"
        tests = [self.draw(True, True), self.draw(True, False)]
        if present:
            results = [self.act(q, True, passed) for q, passed in zip(tests, [danger, safe])]
            self.rng.shuffle(results)
            line = " | ".join(results)
        else:
            line = "missed check, no recorded pair"
        if self.verbose or t in (0, 1, 2, 19, 20, 38, 39):
            week = t + 12 if self.screen_first else 2 + (t * 49) // 39
            print(f"Week {week:02}  {mode:<12}  → W{week + 1:02}  {line}")


def local_summary(screen, passed, cue, game):
    # The synthetic calendar need not be persisted. A real app would separately
    # keep a temporary outstanding-arm ID and a deck cursor between visits.
    disposition = "stay" if not passed else ("try" if acceptable(cue, game) else "retire")
    state = {"v": 2, "decision": disposition}
    if screen:
        state["screen"] = screen
    if passed:
        for label, row in (("cue", cue), ("game", game)):
            state[label] = list(vars(row).values())
    return json.dumps(state, separators=(",", ":")).encode()


def benchmark(n):
    print("\nSynthetic years only. Percentages use all years unless conditional.")
    print(f"{'world':20} screen%   adopt%   direct%   adopt|screen%   Brier pooled/split")
    for w in WORLDS:
        passed = adopted = direct = 0
        common = split = 0.
        for idx in range(n):
            s, ok, c, g = synthetic_year(w, 43000 + idx)
            cleared = acceptable(c, g)
            passed += ok
            direct += cleared
            adopted += ok and cleared
            a, b = pooled_and_split_loss(w, s)
            common += a
            split += b
        conditional = 100 * adopted / passed if passed else float("nan")
        print(f"{w.label:20} {100*passed/n:6.2f}   {100*adopted/n:6.2f}    {100*direct/n:6.2f}"
              f"         {conditional:6.2f}         {common/n:.4f}/{split/n:.4f}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--trace", action="store_true")
    p.add_argument("--screen-first", action="store_true", help="run the rejected mechanism-first variant")
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--years", type=int, default=5000)
    p.add_argument("--world", choices=[w.label for w in WORLDS], default="large")
    args = p.parse_args()
    require(0 <= args.years <= 100000, "bad number of years")
    self_check()
    exercises = deck()
    require(len(exercises) == 200, "need 200 verified episodes")
    demo = Demo(exercises, args.seed, args.trace, args.screen_first)
    world = next(w for w in WORLDS if w.label == args.world)
    print(f"Illustrative player, {world.label}, seed {args.seed}. All responses simulated.")
    s, passed, c, g = synthetic_year(world, args.seed, demo)
    require(demo.used == (80 * args.screen_first + 120 * passed), "episode count")
    if passed:
        print("Week 52  Recorded paired passes, cue and game", c.both, g.both)
        print("         One-sided randomization p", round(one_sided(g.both, c.both), 5))
        print("         Safe opportunities taken, cue and game", c.safe, g.safe)
    summary = local_summary(s, passed, c, g)
    print("Proposed local summary", len(summary), "bytes", summary.decode())
    if args.years:
        benchmark(args.years)


if __name__ == "__main__":
    main()
