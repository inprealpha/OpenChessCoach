import chess as c, chess.syzygy as syz, random as r, time, collections, json, sys
from chess import square_rank as rank,square_file as file,square_name as sq,square_distance as dist
T=syz.open_tablebase("tables")
B=c.Board
r.seed(21)
K=c.KING; R=c.ROOK; P=c.PAWN
W=c.WHITE; BL=c.BLACK
def val(b):
    return T.probe_wdl(b)*(1 if b.turn else -1)
def moves(b):
    out={}
    for m in b.legal_moves:
        b.push(m)
        out[m.uci()]=val(b)
        b.pop()
    return out
def board(wk,p,bk,wr,br,t=W):
    if len(set([wk,p,bk,wr,br]))<5: return
    b=B(None)
    for q,k,col in [(wk,K,W),(p,P,W),(bk,K,BL),(wr,R,W),(br,R,BL)]: b.set_piece_at(q,c.Piece(k,col))
    b.turn=t
    if b.is_valid(): return b
sqs=list(range(64))
adj={i:[j for j in sqs if dist(i,j)==1] for i in sqs}
rook={i:[j for j in sqs if (file(i)==file(j))^(rank(i)==rank(j))] for i in sqs}
calls=collections.Counter()
def scan(n):
    seen=set()
    t0=time.time()
    count=0
    for z in range(n):
        if z%20000==19999: print(z,count,round(time.time()-t0,1),calls,file=sys.stderr,flush=True)
        p=r.randint(16,47)
        wk=r.choice([q for q in sqs if dist(q,p)<=2 and rank(q)>=rank(p)-1 and q!=p])
        br=r.choice([q for q in sqs if dist(q,p)<=3 and abs(file(q)-file(p))<=2 and q!=p])
        if dist(wk,br)<=1 or (rank(br)==rank(p)+1 and abs(file(br)-file(p))==1): continue
        bk=r.choice(adj[br])
        if dist(bk,wk)<=1: continue
        splt=[]
        for q in [wk]+adj[wk]:
            if q==p or dist(q,br)<=1: continue
            b=B(None)
            b.set_piece_at(q,c.Piece(K,W))
            b.set_piece_at(p,c.Piece(P,W))
            b.set_piece_at(br,c.Piece(K,BL))
            if not b.is_valid(): continue
            v=val(b)
            splt.append((q,v))
        if len({v for q,v in splt})<2: continue
        calls['split']+=1
        r.shuffle(rook[br])
        for wr in rook[br][:5]:
            if wr in [bk,p,wk]: continue
            m=c.Move(wr,br)
            adv={0:[],2:[]}
            for q,v in sorted(splt,key=lambda x:x[1]):
                if v==2 and not adv[0]: break
                if dist(q,bk)<=1: continue
                b=board(q,p,bk,wr,br)
                if b is None or b.is_check() or not b.is_legal(m) or val(b)!=2: continue
                calls['hasWin'+str(v)]+=1
                adv[v].append(q)
            for q1 in adv[0]:
              for q2 in adv[2]:
                if dist(q1,q2)>1: continue
                if (q1,q2,p,bk,wr,br) in seen: continue
                calls['foundPair']+=1
                seen.add((q1,q2,p,bk,wr,br))
                opts=[]
                for old in rook[br]:
                    if old in [wr,p,bk,q1,q2] or old in rook[wr]: continue
                    black=c.Move(old,br)
                    a=board(q1,p,bk,wr,old,BL)
                    b=board(q2,p,bk,wr,old,BL)
                    if not a or not b or not a.is_legal(black) or not b.is_legal(black): continue
                    if val(a)!=2 or val(b)!=2: continue
                    opts.append(old)
                if not opts: continue
                calls['goodPair']+=1
                va=moves(board(q1,p,bk,wr,br))
                vb=moves(board(q2,p,bk,wr,br))
                out=dict(wkD=sq(q1),wkW=sq(q2),p=sq(p),bk=sq(bk),wr=sq(wr),br=sq(br),pre=[sq(x) for x in opts],D=va,W=vb,wd=[k for k,v in va.items() if v==2],ww=[k for k,v in vb.items() if v==2])
                print(json.dumps(out),flush=True)
                count+=1
if __name__=='__main__': scan(int(sys.argv[1]))
