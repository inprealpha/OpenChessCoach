"""Select exactly one first turn from already certified cards. See SCHEMA.md."""
from __future__ import annotations

import json
import sys

HORIZON = 7  # An expiry for a tentative teaching choice, not a memory law.


def _answer(action, card=None, reason="unavailable"):
    return {
        "action": action,
        "id": card["id"] if card else None,
        "seconds": card[action + "_s"] if card else 0,
        "reason": reason,
        "opening": {"try": "move", "show": "line", "pass": "none"}[action],
    }


def _eligible(card, goal, seen, avoid, day):
    if card.get("ready") is not True or (card["game"] and card["day"] > day):
        return False
    if any(card.get(k) != v for k, v in goal.items()):
        return False
    if card["topic"] in avoid and not ("topic" in goal or "id" in goal):
        return False
    return "id" in goal or card["board"] not in seen


def _rank(card, mode):
    # Prefer the latest personal game, then significance, then an affordable turn.
    own = card["game"] is not None
    return (not own, -card["day"] if own else 0, -card["tier"],
            mode != "try", card[mode + "_s"], card["id"])


def _choose(request, adapt):
    mode = request.get("mode", "auto")
    if mode == "stop":
        return _answer("pass", reason="stop")
    budget = min(request.get("seconds", 90), 90)
    if budget <= 0:
        return _answer("pass", reason="time")
    day = request["day"]
    goal, mem = request.get("goal", {}), request.get("memory", {})
    hist = mem.get("history", [])
    seen = {e["board"] for e in hist}
    avoid = set(mem.get("avoid", []))
    fixed = mem.get("prefer") if mode == "auto" else mode
    usable = [c for c in request["cards"] if _eligible(c, goal, seen, avoid, day)]
    options = []
    for card in usable:
        action = fixed or ("try" if card["try_s"] <= budget else "show")
        if card[action + "_s"] <= budget:
            options.append((card, action))
    if not options:
        return _answer("pass", reason="time" if usable else "unavailable")

    # A specific request scopes even a promise. No unsolicited substitutions.
    options.sort(key=lambda ca: _rank(*ca))
    ticket = mem.get("return")
    if ticket and ticket["due"] <= day <= ticket["through"]:
        for card, action in options:
            if (card["topic"] == ticket["topic"] and action == "try"
                    and card["board"] not in seen):
                return _answer(action, card, "request" if goal else "return")

    card, action = options[0]
    reason = "request" if goal else "game" if card["game"] else "exercise"
    if not adapt or action != "try" or card["board"] in seen:
        return _answer(action, card, reason)

    # One unresolved observation gets a short-lived tie break. Don't trade down
    # to a weaker, older or unrelated game, or trade away a turn.
    if hist and hist[-1]["result"] == "helped" and 1 <= day - hist[-1]["day"] <= HORIZON:
        for other, turn in options:
            if (turn == "try" and other["game"] == card["game"]
                    and other["tier"] == card["tier"]
                    and other["topic"] == hist[-1]["topic"]):
                if other != card:
                    return _answer(turn, other, "request" if goal else "continuation")
                break

    # Change how we teach once, never a permanent prediction of ability.
    # A shown line, success, skip or aided solution breaks this streak.
    recent = [e for e in hist if e["topic"] == card["topic"]
              and 0 <= day - e["day"] <= HORIZON][-2:]
    if (not fixed and len({e["board"] for e in recent}) == 2
            and all(e["result"] == "miss" for e in recent)):
        return _answer("show", card, "request" if goal else "continuation")
    return _answer(action, card, reason)


def baseline(request):
    """Recent game first with exactly the same permissions, budget and promises."""
    return _choose(request, False)


def decide(request):
    return _choose(request, True)


if __name__ == "__main__":
    choose = {"decide": decide, "baseline": baseline}[sys.argv[1] if len(sys.argv) > 1 else "decide"]
    for line in sys.stdin:
        if line.strip():
            print(json.dumps(choose(json.loads(line))))
