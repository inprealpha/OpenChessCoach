"""Read a compact, verified sample of the coach's decisions without spoilers elsewhere."""

from __future__ import annotations

import json

from coach import BASE, packet, proof, read_studies, route, verify
from history import replay
from ideas import PLAN_FILE, context, parse_plans, predicates
from retrieval import library
from transfer import PACK, feedback, verify_example


def demo():
    s = verify(read_studies()["01"])
    print("1   Can the king take the queen?\n")
    print(proof(s))
    print("\n2   Same position, different question\n")
    questions = json.loads((BASE / "examples" / "questions.json").read_text())
    for q in questions[:4]:
        request = json.loads(packet(s, q["quote"]))
        plan = json.dumps(dict(study=s.fingerprint, task=q["chosen"]))
        task = route(s, plan)
        print(f"  “{q['quote']}”")
        print("  " + request["offered"][task])
    print("\nThese fictional questions use recorded choices from the designing agent.")
    print("The exercise types are checked locally. No external model runs.")
    print("\n3   A different game\n")
    library_words, _ = library()
    item = json.loads(PACK.read_text())["01"]
    second = verify_example(item, library_words["01"])
    print(feedback(item, second, s))
    print("\n4   When an explanation fails\n")
    draft = json.loads((BASE / "examples" / "blocked_target.json").read_text())
    b = replay(draft)
    m = b.parse_uci(draft["m"])
    facts = predicates(context(b), m, b.gives_check(m))
    p = parse_plans(PLAN_FILE.read_text())
    if p[0].match(facts) or not p[5].match(facts):
        raise ValueError("The two different targeting mechanisms have been conflated")
    print("23.Bg5 Qxe5 24.Bxd8 looks like a bishop finishing an earlier attack.")
    print("On e7 the queen was blocking the line to d8. The rook became a target")
    print("only after the queen moved. The original hypothesis fails here.")
    print("\n5   What remains next week\n")
    record = json.loads((BASE / "results" / "memory.json").read_text())
    events = record["events"]
    print(f"Of {events['people']:,} accounts with an opportunity, "
          f"{events['ever_offer']} reached the offer threshold.")
    print(f"{events['subsequent_observation']} had a later chance. "
          f"{events['subsequent_defended']} defended, "
          f"{events['subsequent_other']} made a different mistake and "
          f"{events['subsequent_matched']} repeated this one.")
    print("These were historical games. No intervention occurred.")
    print("\nThe local record stores counts and outcomes. It never names a motive.")
    print("Play with python3 coach.py play 02 or try python3 transfer.py play 02.")


if __name__ == "__main__":
    demo()
