"""Tiny local cue policy plus synthetic counterexamples, using Python 3.10+.

One state per learner, narrow skill and practice context. An external lesson
runner validates chess moves and task novelty. No chess position is retained.
"""
from dataclasses import dataclass
from enum import Enum, auto


class Evidence(Enum):
    # Independent outcomes require a first, delayed, mixed, two-position test.
    FRESH_PASS = auto()
    FRESH_MISS = auto()
    BROAD_HELPED = auto()
    BOTH_HELPED = auto()   # Broad was tried first. Focus only came second.
    FOCUS_HELPED = auto()  # Focus was the only cue offered.
    WORKED = auto()        # Coach showed the solution.
    SKIP = auto()          # Includes missing or invalid outcomes.


def delayed_result(*, days, novel, both_first_tries, danger, safe):
    """Return None when the test is ineligible, else an independent boolean.

    The two items must be locked before any feedback and come from held-out
    position families. 'danger' and 'safe' are chess-validated line results.
    """
    if not (2 <= days <= 7 and novel and both_first_tries):
        return None
    if danger is None or safe is None:
        return None
    return danger and safe


@dataclass
class CueState:
    after_both: int = 0
    independent: int = 0
    direct_suspended: bool = False

    def offer_focus_first(self):
        # Only an optional shortcut AFTER a fresh attempt and a request for help.
        return self.after_both == 2 and not self.direct_suspended

    def accept(self, result, focus_first=False):
        if result is Evidence.SKIP:
            return
        if result is Evidence.FRESH_MISS:
            self.independent = 0
            return
        if result is Evidence.FRESH_PASS:
            self.independent = min(2, self.independent + 1)
            self.after_both = 0
            return
        if focus_first:
            assert result in (Evidence.FOCUS_HELPED, Evidence.WORKED)
        else:
            assert result in (Evidence.BROAD_HELPED, Evidence.BOTH_HELPED, Evidence.WORKED)
        self.independent = 0
        if result is Evidence.BOTH_HELPED:
            self.after_both = min(2, self.after_both + 1)
        else:
            self.after_both = 0
        if focus_first and result is Evidence.WORKED:
            self.direct_suspended = True


def trial(trace, adaptive):
    """Synthetic replies to cues, conditional on an unsuccessful first try.

    b solves after either cue, f needs focus, p requires broad THEN focus.
    The simulated learner accepts every offered shortcut. The hidden type is
    available only to this evaluator. The cue policy sees the response only.
    """
    state = CueState()
    prompts = excess_help = reveals = 0
    for kind in trace:
        assert kind in 'bfp'
        direct = adaptive and state.offer_focus_first()
        prompts += 1
        if direct:
            excess_help += kind == 'b'
            result = Evidence.WORKED if kind == 'p' else Evidence.FOCUS_HELPED
        elif kind == 'b':
            result = Evidence.BROAD_HELPED
        else:
            prompts += 1
            result = Evidence.BOTH_HELPED
        reveals += result is Evidence.WORKED
        state.accept(result, direct)
    return prompts, excess_help, reveals


def self_test():
    fresh = dict(days=3, novel=True, both_first_tries=True, danger=True, safe=True)
    assert delayed_result(**fresh) is True
    assert delayed_result(**(fresh | dict(safe=False))) is False
    for change in [dict(days=1), dict(days=8), dict(novel=False),
                   dict(both_first_tries=False), dict(safe=None)]:
        assert delayed_result(**(fresh | change)) is None
    s = CueState()
    s.accept(Evidence.BOTH_HELPED)
    assert not s.offer_focus_first()
    s.accept(Evidence.BOTH_HELPED)
    s.accept(Evidence.SKIP)
    assert s.offer_focus_first()
    s.accept(Evidence.FRESH_PASS)
    assert not s.offer_focus_first() and s.independent == 1
    s.accept(Evidence.FRESH_PASS)
    assert s.independent == 2
    s.accept(Evidence.FRESH_MISS)
    assert s.independent == 0
    assert trial('f' * 12, True) == (20, 0, 0)
    assert trial('p' * 12, True) == (23, 0, 1)
    assert trial('ffb' * 4, True) == (20, 4, 0)


if __name__ == '__main__':
    self_test()
    print('SYNTHETIC TRACES. Each cell gives prompts, excessive hints, solution reveals.')
    print(f'{"Need across 12 rescues":<26}{"Broad first":>14}{"Shortcut":>16}')
    for name, trace in [('Broad suffices', 'b' * 12), ('Focus needed', 'f' * 12),
                        ('Intermittent recovery', 'ffb' * 4), ('Both in order', 'p' * 12)]:
        print(f'{name:<26}{str(trial(trace,False)):>14}{str(trial(trace,True)):>16}')
