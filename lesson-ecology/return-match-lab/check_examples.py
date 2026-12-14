import chess.pgn,chess as c,chess.syzygy,sys
from pathlib import Path
s=Path('examples.pgn').open()
T=c.syzygy.open_tablebase("tables")
n=0
def inspect(node):
 global count
 b=node.board()
 assert b.is_valid()
 count+=1
 if len(b.piece_map())<=5:
    val=T.probe_wdl(b)*(1 if b.turn else -1)
    print('.'*node.ply(),node.san() if node.parent else '*',val)
 for sub in node.variations:inspect(sub)
while True:
 g=chess.pgn.read_game(s)
 if g is None:break
 assert not g.errors
 n+=1;count=0
 inspect(g)
 if n==1: assert g.end().board().is_stalemate()
 if n==5: assert c.B8 in g.end().board().attackers(c.BLACK,c.B2)
 if n==6: assert c.E4 in g.end().board().attackers(c.BLACK,c.F3)
 print('variation tree',n,count)
assert n==6
