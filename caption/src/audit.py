"""Independent chess-rule audit of each condition, end square and rendered text."""
import argparse, collections, json, os, re, statistics, sys
from pathlib import Path
from types import SimpleNamespace
from functools import lru_cache
import chess
from PIL import ImageFont

name=chess.square_name
role=chess.piece_name
def step(before,uci):
    m=chess.Move.from_uci(uci)
    if not before.is_legal(m): return None
    assert before.outcome(claim_draw=False) is None and not before.is_fifty_moves() and not before.is_repetition()
    a,b=m.from_square,m.to_square
    k=b if not before.is_en_passant(m) else b+(8 if before.turn==chess.BLACK else -8)
    post=before.copy()
    post.push(m)
    victim=before.piece_type_at(k)
    return SimpleNamespace(a=a,b=b,k=k,A=name(a),B=name(b),K=name(k),who=role(before.piece_type_at(a)),
      new=role(post.piece_type_at(b)),taken=role(victim) if victim else None,post=post,pre=before,m=m,
      san=before.san(m),direct=b in post.checkers(),check=post.is_check(),mate=post.is_checkmate())
def replay(root,line,sans):
    seq=[]
    for uci,san in zip(line,sans,strict=True):
        m=step(root,uci)
        assert m and m.san==san,(uci,san)
        root=m.post
        seq.append(m)
    return seq+[None]*(4-len(seq))
def recaps(x,target=None):
    pos=x.post
    dest=x.b if target is None else target
    return [m for m in pos.generate_legal_captures() if (m.to_square if not pos.is_en_passant(m) else m.to_square+(8 if pos.turn==chess.BLACK else -8))==dest]
def check_text(c,expected,focus):
    assert c['text']==expected,(c['text'],expected)
    assert c['focus']==name(focus)
def attack(x,s):
    pos=x.post
    return s in pos.attacks(x.b) and s in pos.pin(not pos.turn,x.b)
def audit(root,p,r,u,v,b,t,w,s,c):
    k=c['kind']
    def ok(text,focus): check_text(c,text,focus)
    if k=='mated':
        assert r.mate and not (s and s.mate)
        ok(f'After {p.san}, they can give checkmate on {r.B}.',r.b)
    elif k=='mate':
        assert b.mate
        ok(f'You can give checkmate on {b.B}.',b.b)
    elif k=='recover':
        assert s and s.taken==r.taken and not recaps(r) and recaps(s)
        assert r.b not in (b.b,p.b)
        ok(f'{b.san} lets you take back if the {r.A} {r.who} takes on {r.B}.',r.b)
    elif k in ('block','hit','dodge'):
        assert r.taken and r.b==r.k and not r.pre.is_en_passant(r.m)
        start=p.a if r.k==p.b else r.k
        end=b.b if b.a==start else start
        assert root.piece_at(start)==p.post.piece_at(r.k)==b.post.piece_at(end)
        assert not recaps(b,end)
        if k=='block':
            assert chess.between(r.a,r.b)&chess.BB_SQUARES[b.b] and r.b==start==end and not s
            ok(f'{b.san} blocks their {r.who}’s path to your {r.taken} on {r.B}.',start)
        if k=='hit':
            ok(f'After {p.san}, the {r.who} on {r.A} can take your {r.taken}.',r.a)
        if k=='dodge':
            assert b.a==start and b.b!=r.b
            ok(f'After {p.san}, they can take your {r.taken} on {r.B}. {b.san} avoids that.',start)
    elif k=='loose':
        assert r.taken and not s and not recaps(r)
        ok(f'After {p.san}, {r.san} takes your {r.taken}. You can’t take back.',r.b)
    elif k=='cover':
        assert not recaps(r) and s and not s.post.is_fifty_moves() and not s.post.is_insufficient_material() and any(m.from_square==b.b for m in recaps(s))
        ok(f'{b.san} covers {r.B} if their {r.who} moves there from {r.A}.',r.a)
    elif k=='check':
        assert r.direct and not (s and s.check)
        ok(f'After {p.san}, watch for a {r.new} check from {r.B}.',r.b)
    elif k=='aim':
        assert w.a==b.b and attack(b,w.b) and w.taken and w.pre.piece_at(w.b)==b.post.piece_at(w.b)
        verb='gives check and attacks' if b.direct else 'attacks'
        ok(f'From {b.B} your {b.new} {verb} the {w.taken} on {w.B}.',w.b)
    elif k=='aimed':
        assert v.a==r.b and attack(r,v.b) and v.taken and v.pre.piece_at(v.b)==r.post.piece_at(v.b)
        ok(f'After {p.san}, {r.san} attacks your {v.taken} on {v.B}.',v.b)
    elif k=='pass':
        assert b.pre.is_en_passant(b.m)
        ok(f'{b.san} takes the pawn on {b.K} en passant.',b.k)
    elif k=='take':
        assert b.taken and not recaps(b)
        ok(f'{b.san} takes their {b.taken}. They can’t take back right away.',b.b)
    elif k=='only':
        assert list(b.post.legal_moves)==[t.m]
        ok(f'{b.san} leaves them just one legal reply, {t.san}.',t.a)
    elif k=='discover':
        a=chess.parse_square(c['focus'])
        assert a in b.post.checkers() and root.piece_at(a)==b.post.piece_at(a)
        ok(f'{b.san} uncovers a check from your {role(root.piece_type_at(a))} on {name(a)}.',a)
    elif k=='first':
        assert b.k==r.a and b.taken==r.who and not s
        ok(f'You can take the {r.A} {r.who} that could answer {p.san} with {r.san}.',r.a)
    elif k=='prevent':
        assert not s
        ok(f'{b.san} keeps their {r.A} {r.who} off {r.B} for a move.',r.a)
    elif k=='recap':
        assert t.k==b.b and w.k==t.b and t.taken and w.taken
        ok(f'After {b.san} {t.san}, the {w.who} on {w.A} can take back.',w.a)
    elif k=='clear':
        assert w.a!=b.b and b.post.piece_at(b.a) is None and root.piece_at(w.a)==t.post.piece_at(w.a)
        assert w.b==b.a or chess.between(w.a,w.b)&chess.BB_SQUARES[b.a]
        ok(f'{b.san} clears {b.A} for castling.' if w.pre.is_castling(w.m) else f'{b.san} clears {b.A} for your {w.who} on {w.A}.',w.a)
    elif k=='follow':
        assert w.taken or w.direct
        action=f'take their {w.taken} on {w.K}' if w.taken else f'check on {w.B}'
        ok(f'After {b.san} {t.san}, your {w.who} can {action}.',w.b)
    elif k=='route':
        assert b.b==w.a
        ok(f'If they answer {b.san} with {t.san}, your {w.who} can go on to {w.B}.',w.b)
    elif k=='trade':
        assert b.taken and t.taken and t.k==b.b
        ok(f'After {b.san}, their {t.who} on {t.A} can take back.',t.a)
    elif k=='king':
        assert b.check and b.post.legal_moves.count() and all(b.post.piece_type_at(m.from_square)==chess.KING for m in b.post.legal_moves)
        ok(f'{b.san} forces their king to move.',b.b)
    elif k=='count':
        assert b.check
        ok(f'They have {b.post.legal_moves.count()} legal replies to {b.san}.',b.b)
    elif k=='castle':
        assert root.is_castling(b.m)
        a=chess.parse_square(c['focus'])
        z=chess.parse_square(('f' if b.B[0]=='g' else 'd')+b.B[1])
        assert root.piece_at(a)==b.post.piece_at(z)==chess.Piece(chess.ROOK,root.turn)
        ok(f'Castling brings your rook from {name(a)} to {name(z)}.',a)
    elif k=='square':
        a=chess.parse_square(c['focus'])
        piece=b.post.piece_at(a)
        assert attack(b,a) and (not piece or piece.color!=b.pre.turn)
        if b.new=='king':
            assert not b.post.is_attacked_by(b.post.turn,a,occupied=b.post.occupied^chess.BB_SQUARES[b.b])
        detail=f', where their {role(piece.piece_type)} stands' if piece else ''
        ok(f'From {b.B}, your {b.new} covers {name(a)}{detail}.',a)
    else:
        raise ValueError(f'Unexpected rule {k}')

font=ImageFont.truetype(os.environ.get('CAPTION_FONT','/usr/share/fonts/truetype/open-sans/OpenSans-Regular.ttf'),15)
@lru_cache(None)
def width(s): return font.getlength(s)
def wrapped(s,w):
    lines=1
    cur=0
    for word in s.split():
        size=width(word)
        if cur and cur+width(' ')+size>w: cur=0; lines+=1
        cur+=size+(width(' ') if cur else 0)
    return lines
def summary(split):
    meta=json.load(open(split+'.sample.json'))
    rows=[json.loads(s) for s in open(split+'.jsonl')]
    errors=[]
    groups=collections.defaultdict(collections.Counter)
    stats=collections.Counter()
    seen=collections.defaultdict(set)
    lengths=[]
    counts=collections.Counter()
    players=collections.defaultdict(collections.Counter)
    for i,y in enumerate(rows):
        c=y['c']; kind=c['kind'] if c else 'skip'; tier=c['tier'] if c else 'skip'
        counts[kind]+=1
        row={'n':1,'printed':bool(c),'tier_'+tier:1, 'specific':tier in ('contrast','line'),
             'specificWithoutNext':y['fallbackTier'] in ('contrast','line'),'providedWithoutNext':bool(y['fallbackTier']),
             'nextDisagrees':y['replyDisagrees'],'existingTactical':bool(y['tactical'])}
        try:
            root=chess.Board(y['fen'])
            p,r,u,v=replay(root,y['played'],y['notation'][0])
            b,t,w,_=replay(root,y['better'],y['notation'][1])
            s=r and step(b.post,r.m.uci())
            row['reply']=bool(r); row['sameReplyLegal']=bool(s)
            force=lambda a: bool(a and (a.taken or a.check or a.m.promotion))
            row['replyForcing']=force(r);row['betterForcing']=force(b)
            row['eitherForcing']=force(b) or force(r)
            row['bothQuiet']=bool(r and not row['eitherForcing'])
            row['sameForcingReply']=bool(force(r) and s and r.taken==s.taken and r.check==s.check)
            if r and r.taken:
                row['replyTakes']=1
                row['stillTakes']=bool(s and s.taken)
                row['sameCaptureAndRecapture']=bool(s and s.taken==r.taken and r.k not in [p.b,b.b] and bool(recaps(s))==bool(recaps(r)))
                row['replyNoRecapture']=not recaps(r)
            if r and r.check:
                row['replyChecks']=1
                row['stillChecks']=bool(s and s.check)
            if t and w and (w.b==b.a or chess.between(w.a,w.b)&chess.BB_SQUARES[b.a]) and w.a!=b.b:
                row['naiveClear']=1
                row['sharedVacated']=p.a==b.a
            if c:
                audit(root,p,r,u,v,b,t,w,s,c)
                msg=c['text'];lengths.append(len(msg))
                row['over66']=len(msg)>66
                for pixels in (260,280,300,320):
                    row['overTwoLines'+str(pixels)]=wrapped(msg,pixels)>2
                explicit=set(re.findall(r'\b[a-h][1-8]\b',msg))
                row['squareInWords']=bool(explicit)
                row['newSquare']=bool(explicit-{p.B,b.B})
                row['occupiedNewSquare']=any(root.piece_at(chess.parse_square(a)) for a in explicit-{p.B,b.B})
                row['mentionsPlayedOrBetterSAN']=any(re.search(r'(?<!\w)'+re.escape(a.san)+r'(?!\w)',msg) for a in [p,b])
                row['extraSpecific']=row['specific'] and not row['existingTactical']
                row['bothQuietSpecific']=row['specific'] and row['bothQuiet']
                row['bothQuietAny']=row['bothQuiet']
                row['bothStrongBaselinesMiss']=row['specific'] and not row['eitherForcing'] and not row['existingTactical']
                if kind=='square':
                    row['occupiedGeometry']=bool(b.post.piece_at(chess.parse_square(c['focus'])))
                    row['geometryUntouched']=all(c['focus'] not in (m.A,m.B) for m in (r,u,v,t,w) if m)
            row['verified']=bool(c)
            row['coversAnyAfterSilence']=bool(c and not row['existingTactical'] and not row['eitherForcing'])
            row['specificOnExposedHead']=bool(row['specific'] and row['eitherForcing'])
            row['specificNewSquare']=bool(row['specific'] and row.get('newSquare'))
            row['specificNewOccupied']=bool(row['specific'] and row.get('occupiedNewSquare'))
            row['concreteText']=bool(c and not row.get('mentionsPlayedOrBetterSAN'))
        except Exception as ex:
            import traceback
            errors.append([i,y['notation'],c,traceback.format_exc()])
        stats.update(row)
        players[y['player']].update(row)
        for k,v in row.items():
            if v: seen[k].add((y['player'],y['game']))
        for key in [y['grade'],'band'+str(y['band']),y['side']]:
            groups[key].update(row)
    quant=lambda seq: [round(x,3) for x in [min(seq),statistics.median(seq),sorted(seq)[int(len(seq)*.95)],max(seq)]]
    info=dict(meta=meta,counts=stats,byKind=counts,byGroup=groups,byGames={k:len(v) for k,v in seen.items()},
        characters_min_med_p95_max=quant(lengths),players_min_med_p95_max={k:quant([z[k]/z['n'] for z in players.values()]) for k in ['printed','specific','tier_contrast']},errors=errors)
    Path(split+'.audit.json').write_text(json.dumps(info,indent=2)+'\n')
    print(json.dumps({k:v for k,v in info.items() if k not in ['errors','byGroup','byGames']},indent=2))
    print('Errors',len(errors),errors[:2])
    if errors: raise SystemExit(1)
if __name__=='__main__': summary(sys.argv[1] if len(sys.argv)>1 else 'development')
