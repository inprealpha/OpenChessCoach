"""Hand-checked tactical fixtures. Illustrations only. No engine probabilities."""
import json
from lesson import open_lesson, respond, remember

request = {"day": 10, "cards": [
    {"id": "one", "board": "scholar", "game": "sample", "day": 10, "topic": "mate-threat",
     "tier": 2, "ready": True, "show_s": 18, "try_s": 45}]}

# The model game starts 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 4.Qh3.
# Only the local claim "prevents the immediate mate" is tested.
packet = dict(
    board="scholar", certified=True, answer_seen=False, counter_s=45, both_s=75,
    guided_A="After …Nf6, Qxf7 would be mate. Find a defense for Black.", guided_s=45,
    played={"A":"g8f6", "C":"h5h3"},
    A=dict(position="r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
           prompt="Black to move. What would you play?",
           yes=["g7g6", "d8e7", "d8f6", "g8h6"], no=["g8f6", "f8c5"]),
    C=dict(position="r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
           prompt="You played …Nf6. What would you play for White?",
           yes=["h5f7"], no=["h5h3", "c4f7"]),
    correction="After …Nf6, Bxf7+ allows …Ke7. Qxf7 is mate. The bishop protects f7 "
               "and the queen covers e7. One defense is …g6, blocking the queen’s path."
)

# An independent composition. The illustrative line is 1...Ra2? 2.Re8#.
fresh = {"day": 12, "cards": [
    {"id": "two", "board": "rank", "game": None, "day": 0, "topic": "mate-threat",
     "tier": 2, "ready": True, "show_s": 18, "try_s": 45}]}

other = dict(
    board="rank", certified=True, answer_seen=False, counter_s=42, both_s=75,
    guided_A="After …Ra2, Re8 would be mate. Find a defense for Black.", guided_s=45,
    A=dict(position="r5k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1",
           prompt="Black to move. What would you play?",
           yes=["h7h6", "g7g6", "a8f8"], no=["a8a2"]),
    C=dict(position="6k1/5ppp/8/8/8/8/r4PPP/4R1K1 w - - 1 2",
           prompt="Black played …Ra2. What would you play for White?",
           yes=["e1e8"], no=["e1e7"]),
    correction="After …Ra2, Re8 is mate. Black’s own pawns box in the king. "
               "One defense is …h6, giving the king h7."
)

if __name__ == "__main__":
    for order, moves in [("AC", ["g7g6", "c4f7"]), ("CA", ["h5f7", "f8c5"])]:
        plan = open_lesson(request, {"one": packet}, both=order)
        for n in range(3):
            result = respond(plan, moves[:n], elapsed_s=23*n)
            print(json.dumps(result, ensure_ascii=False))
        # The learner explicitly accepts this single follow-up.
        saved = remember(None, plan, result, accepted=True)
        follow = open_lesson(fresh, {"two": other}, practice=saved)
        print("Next board", json.dumps(respond(follow), ensure_ascii=False))
