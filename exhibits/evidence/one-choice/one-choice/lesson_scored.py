"""Conservative follow-up to coach.py. One board, one move unless both requested.

A = alternative before the historical move. C = counter after it.
Call open_lesson once. Pass its private result and cumulative taps to respond.
The phone displays only the returned prompt or feedback. No engine calls.
"""
from coach import baseline, decide, HORIZON


def window(request):
    """Exactly sufficient history for this candidate set, assuming chronological
    events. Build locally on the desktop. Does not delete or persist anything.
    """
    memory = request.get("memory", {})
    history = memory.get("history", [])
    if not history:
        return request
    boards = {c["board"] for c in request["cards"]}
    remaining = {c["topic"]: 2 for c in request["cards"]}
    selected = {len(history)-1}
    for i in range(len(history)-1,-1,-1):
        e = history[i]
        if e["board"] in boards:
            selected.add(i)
            boards.remove(e["board"])
        if remaining.get(e["topic"], 0) and request["day"] - e["day"] <= HORIZON:
            selected.add(i)
            remaining[e["topic"]] -= 1
    kept = [history[i] for i in sorted(selected)]
    return dict(request, memory=dict(memory, history=kept))


def select(request):
    """An unasked change cannot buy more time or take away the player's turn."""
    view = window(request)
    standard, proposed = baseline(view), decide(view)
    if proposed["action"] == standard["action"] and proposed["seconds"] <= standard["seconds"]:
        return proposed
    return standard


def open_lesson(request, packets, *, allow_flip=False, both=None, practice=None):
    """Optional both='AC' or 'CA' means the player chose one extra move today.
    allow_flip is standing permission for either side. practice is ONE previously
    accepted invitation, never inferred. Consume it on first use or cancellation.
    Packets are already verified against the selected board by the desktop.
    """
    if both not in (None, "AC", "CA"):
        raise ValueError("the additional move needs a defined order")
    chosen = select(request)
    if chosen["action"] == "pass":
        return dict(chosen, order="")
    card = next(c for c in request["cards"] if c["id"] == chosen["id"])
    packet = packets.get(chosen["id"])
    if not packet or packet.get("board") != card["board"] or not packet.get("certified"):
        return dict(id=None, action="pass", seconds=0, reason="unavailable", order="")
    today, memory = request["day"], request.get("memory", {})
    check = memory.get("return")
    is_check = bool(check and check["topic"] == card["topic"]
                    and check["due"] <= today <= check["through"])
    played = packet.get("played", {})
    known = (packet.get("answer_seen", True) or
             any(move in packet[k]["yes"] for k,move in played.items()) or
             any(e["board"] == card["board"] for e in memory.get("history", [])))
    primed = bool(request.get("goal", {}).get("topic"))
    order = "A" if chosen["action"] == "try" else ""
    used = False
    if order and not is_check and packet.get("C"):
        if both and packet["both_s"] <= min(90, request.get("seconds", 90)):
            order = both
            chosen = dict(chosen, seconds=packet["both_s"])
        elif (not both and not known and not request.get("goal")
              and packet["counter_s"] <= chosen["seconds"]):
            used = bool(practice and practice["topic"] == card["topic"]
                        and practice["board"] != card["board"]
                        and 1 <= today - practice["day"] <= HORIZON)
            recent_misses = decide(request)["action"] == "show"
            if (used and practice["next"] == "C") or (not used and allow_flip and recent_misses):
                order = "C"
                chosen = dict(chosen, seconds=packet["counter_s"])
    return dict(chosen, order=order, packet=packet, card=card, day=today,
                used=used, exposed=bool(known or primed), review=card["game"] is not None)


def _observations(lesson, turns):
    marks = {}
    for role, move in zip(lesson["order"], turns):
        certificate = lesson["packet"][role]
        marks[role] = ("+" if move in certificate["yes"] else
                       "-" if move in certificate["no"] else "?")
    return marks


def respond(lesson, taps=(), elapsed_s=0):
    """No mid-pair feedback. A '-' is a certified counterexample, not a diagnosis.
    'show' reveals the common correction. 'stop'/'skip' never reveal anything.
    Unknown legal moves need desktop review. Legality is checked upstream.
    """
    if lesson["action"] == "pass":
        return {"state": "pass", "reason": lesson["reason"]}
    order, card, packet = lesson["order"], lesson["card"], lesson["packet"]
    if any(t in ("stop", "skip") for t in taps):
        return {"state": "left"}
    voluntary = "show" in taps
    turns = taps[:taps.index("show")] if voluntary else taps
    if len(turns) > len(order):
        raise ValueError("too many turns")
    available = lesson["seconds"] - elapsed_s - card["show_s"]
    if available < 0 or (not available and len(turns) < len(order) and not voluntary):
        return {"state": "paused"}
    if len(turns) < len(order) and not voluntary:
        role = order[len(turns)]
        return {"state": "ask", "board": packet[role]["position"],
                "prompt": packet[role]["prompt"]}
    marks = _observations(lesson, turns)
    # This can offer a specific kind of practice. It cannot identify ability.
    # The paired task itself gives clues. A replay may reflect recognition.
    replay = any(packet.get("played", {}).get(role) == move for role, move in zip(order, turns))
    exposed = lesson["exposed"] or replay
    offer = None
    if (len(marks) == 2 and not exposed and marks[order[0]] == "+" and marks[order[1]] == "-"):
        offer = dict(board=card["board"], topic=card["topic"], day=lesson["day"], next=order[1])
    return dict(state="feedback", correction=packet["correction"], observed=marks,
                evidence="exposed" if exposed else "review" if lesson["review"] else "exercise",
                offer=offer, needs_review="?" in marks.values())


def remember(previous, lesson, result, *, accepted=False, forget=False):
    """Return zero or one practice request. Silent completion never implies consent."""
    if forget or result["state"] == "left":
        return None
    if accepted and result.get("offer"):
        return dict(result["offer"])
    if lesson.get("used") or (previous and lesson.get("day", previous["day"]) - previous["day"] > HORIZON):
        return None
    return previous
