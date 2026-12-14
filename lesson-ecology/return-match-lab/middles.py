"""Handwritten textbook openings. Count opportunities, not player data."""
import chess as c,json,sys,collections
lines={
'Italian':'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Be6 Nf1 Qd7 Be3 Bxe3 Nxe3',
'Spanish':'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7 Nbd2 cxd4 cxd4',
'Four knights':'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5 Bxc3 bxc3 Qe7 Re1 Nd8 d4 Ne6 Bc1 c5',
'Scotch':'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 Ne5 Be2 Qg6 O-O d5 Bh5 Qf6 f4 Nc4 e5',
'French':'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5 Bb2 Bd7 Be2 Rc8 O-O Be7',
'Caro':'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bf4 Ngf6 O-O-O',
'Najdorf':'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4',
'Dragon':'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8 Bb3 Ne5 h4 h5',
'Rossolimo':'e4 c5 Nf3 Nc6 Bb5 g6 Bxc6 dxc6 d3 Bg7 h3 Nf6 Nc3 O-O Be3 b6 Qd2 Re8 O-O-O e5 Bh6 Bh8',
'London':'d4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Bd3 c5 c3 Nc6 Nbd2 b6 Qe2 Bb7 O-O Qc7 Rfe1 Rfe8 e4',
'QGD':'d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5 Bxe7 Qxe7 O-O Nxc3 Rxc3',
'Exchange QGD':'d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nge2 Re8 O-O Nf8 f3 Be6 Rae1',
'Slav':'d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O Qe2 Nbd7 e4 Bg6 Bd3 Re8',
'Nimzo':'d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7 Bd3 e5 Qc2',
'Kings Indian':'d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 b4 Nh5 Re1 f5 Ng5 Nf6',
'Catalan':'d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7 Bd2 Be4 Qc1 Nc6 e3',
'English':'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O Be7 d3 O-O Be3 Be6 Rc1 f5 Na4 Nxa4 Qxa4',
'Scandinavian':'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Nd5 Qd8 Nxf6+ Qxf6 O-O Nd7 Re1 Bd6',
}
def options(b):
 k=[0,1,3,3,5,9,100]
 q={}
 for m in b.legal_moves:
    if b.is_capture(m) or b.gives_check(m) or b.piece_type_at(m.from_square) not in (2,3,4,5):continue
    piece=k[b.piece_type_at(m.from_square)]
    b.push(m)
    captures=[]
    for x in b.generate_legal_captures():
        if x.to_square!=m.to_square or k[b.piece_type_at(x.from_square)]!=piece:continue
        b.push(x)
        re=[a.uci() for a in b.generate_legal_captures() if a.to_square==m.to_square]
        if re: captures.append((x.uci(),re))
        b.pop()
    b.pop()
    if captures:q[m.uci()]=captures
 return q
if __name__=='__main__':
 jobs=[];roots=[];seen=set()
 for name,line in lines.items():
   b=c.Board()
   for token in line.split():
    try:b.push_san(token)
    except:print('bad',token,name,b.fen());raise
    if b.turn or b.is_check() or not 4<=b.fullmove_number<=12 or b.board_fen() in seen:continue
    seen.add(b.board_fen())
    q=options(b)
    if not q:continue
    moves=[m.uci() for m in b.move_stack]
    jobs.append([c.STARTING_FEN,moves,1300]);roots.append(dict(name=name,fen=b.fen(),moves=moves,options=q))
 print('eligible',len(seen),'shape',len(jobs),'offers',sum(len(r['options']) for r in roots))
 json.dump(jobs,open('middlejobs.json','w'));json.dump(roots,open('middleroots.json','w'))
