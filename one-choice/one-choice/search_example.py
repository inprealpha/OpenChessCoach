"""Search for an opposing illustration. Never used for estimating prevalence."""
import random
import chess
from itertools import islice

rng = random.Random(306)
def search(count=3500):
    for _ in range(count):
        b = chess.Board(None)
        b.turn = chess.BLACK
        others = rng.choice(["QRrpp","QRrnp","QRrnp","QRBrpn","QRrqp","QRqr","QBRqr","QRrr","QBRrq","QBRrr","QRRqr"])
        men = "kK"+others
        king = rng.choice([chess.H8,chess.G8,chess.A8,chess.B8,chess.H7])
        player = rng.choice([chess.A1,chess.G1,chess.F1,chess.F5,chess.F6,chess.B5])
        spots = [king, player] + rng.sample([s for s in range(64) if s not in (king, player)],len(others))
        for p,s in zip(men,spots):
            b.set_piece_at(s,chess.Piece.from_symbol(p))
        if not b.is_valid() or b.is_check() or b.legal_moves.count()<12:
            continue
        positive, others, best = 0, 0, (0,None,0)
        for m in list(b.legal_moves):
            b.push(m)
            replies = list(b.legal_moves)
            wins = 0
            for r in replies:
                if b.gives_check(r):
                    b.push(r)
                    wins += int(b.is_checkmate())
                    b.pop()
            b.pop()
            if wins==0:
                positive+=1
                if positive>2:
                    break
            else:
                others+=1
                if wins/len(replies) > best[0]:
                    best = (wins/len(replies),m,wins)
        if 0<positive<3 and positive/(positive+others)<best[0] and best[2]>1:
            yield b.fen(),str(best[1]),positive,positive+others,best[0],best[2]
if __name__=="__main__":
    for item in islice(search(),3):
        print(item,flush=True)
