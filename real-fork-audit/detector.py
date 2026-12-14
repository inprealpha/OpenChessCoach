"""Game-derived contrasts. No stored opening pairs, engine, or external services."""
from collections import Counter, defaultdict
from functools import lru_cache
from itertools import permutations
from typing import NamedTuple
import chess

class Visit(NamedTuple):
    order: int
    day: str
    recent: bool
    seen: str
    count: int
    side: int
    route: tuple
    reply: str
    play: str
    san: str
    capture: int | None
    position: tuple

class Option(NamedTuple):
    move: str
    to: int
    actor: int
    target: int | None
    check: bool
    mate: bool
    recapture: bool
    direct: bool
    opens: bool

class Facts(NamedTuple):
    before: str
    after: str
    options: tuple
    taking: frozenset
    checks: frozenset
    check: bool
    own: int
    quiet: bool

class Contrast(NamedTuple):
    a: list
    b: list
    fa: Facts
    fb: Facts
    change: tuple
    checks: tuple
    previous: bool

VALUES=(0,1,3,3,5,9,99)
def compact(board):
    return board.fen(en_passant='legal').rsplit(' ',2)[0]

@lru_cache(maxsize=18000)
def parse(path):
    if not path:
        return chess.Board(),None
    board=parse(path[:-1])[0].copy(stack=False)
    move=board.push_san(path[-1])
    return board,move

def moves(movetext):
    """Legal full prefix or no game. Keep only cached early board positions."""
    prefix=()
    board=parse(prefix)[0]
    steps=[]
    for s in movetext[:10]:
        prefix+=s,
        if len(prefix)<=6:
            after,move=parse(prefix)
        else:
            after=board.copy(stack=False)
            move=after.push_san(s)
        if not move: raise ValueError('null move')
        steps.append((board,move,after))
        board=after
    return steps

def inspect(games, stats):
    """History and recent-window semantics mirror the linked-account contract."""
    grouped=defaultdict(lambda:defaultdict(list))
    decisions=defaultdict(list)
    color=[0,0]
    days=['','']
    for idx, game in enumerate(games[:150]):
        try:
            steps=moves(game.moves)
        except ValueError:
            stats['illegal']+=1
            continue
        day=game.date[:10]
        color[game.side]+=1
        if color[game.side]==15: days[game.side]=day
        recent=color[game.side]<=15 or (day and day>=days[game.side])
        visited=set()
        for i in range(len(steps)-1, 0, -1):
            if i%2 != game.side: continue
            board,move,after=steps[i]
            decision=board._transposition_key()
            if decision in visited: continue
            visited.add(decision)
            parent,reply,_=steps[i-1]
            seen=steps[i+1][1].uci() if i+1<len(steps) else ''
            capture=chess.PAWN if board.is_en_passant(move) else board.piece_type_at(move.to_square)
            v=Visit(idx,day,recent,seen,i//2+1,game.side,game.moves[:i-1],reply.uci(),move.uci(),game.moves[i],capture,decision)
            decisions[decision].append(v)
            grouped[parent._transposition_key(),v.play][v.reply].append(v)
    return grouped,decisions

@lru_cache(maxsize=10000)
def facts(route,reply,play):
    board=parse(route)[0].copy(stack=False)
    quiet=not board.is_capture(chess.Move.from_uci(reply))
    opp=board.push_uci(reply)
    quiet = quiet and not board.is_check()
    before=compact(board)
    us=board.push_uci(play)
    after=compact(board)
    options=[]
    legal=list(board.legal_moves)
    for m in legal:
        capture=board.is_capture(m)
        if board.is_en_passant(m) or m.promotion: continue
        actor=board.piece_type_at(m.from_square)
        target=board.piece_type_at(m.to_square) if capture else None
        board.push(m)
        check=board.is_check()
        if check or capture:
            mate=check and board.is_checkmate()
            takes=bool(capture and any(board.generate_legal_captures(to_mask=chess.BB_SQUARES[m.to_square])))
            direct=(m.from_square==opp.to_square)
            opens=bool(chess.between(m.from_square,m.to_square) & chess.BB_SQUARES[opp.from_square])
            options.append(Option(m.uci(),m.to_square,actor,target,check,mate,takes,direct,opens))
        board.pop()
    return Facts(before,after,tuple(options),frozenset(x.to for x in options if x.target),frozenset(x.move for x in options if x.check),board.is_check(),board.occupied_co[not board.turn],quiet)

def contrasts(grouped, count):
    """Identical legal parent, different opposing moves, same response. Compare both ways."""
    for branches in grouped.values():
        if len(branches)<2: continue
        for a,b in permutations(branches.values(),2):
            va,vb=a[0],b[0]
            if va.order==vb.order and not any(x.order!=y.order for x in a for y in b):
                continue
            count['raw']+=1
            if va.count<2 or vb.count<2: continue
            count['after_own_first']+=1
            if va.san!=vb.san or va.capture!=vb.capture: continue
            fa,fb=(facts(v.route,v.reply,v.play) for v in (va,vb))
            if fa.after==fb.after: continue
            count['same']+=1
            change=tuple(x for x in fb.options if x.target and x.to not in fa.taking and fa.own & chess.BB_SQUARES[x.to])
            checks=tuple(x for x in fb.options if x.check and x.move not in fa.checks)
            if not change and not checks: continue
            yield Contrast(a,b,fa,fb,change,checks,va.capture is not None)

def recent_match(c, decisions, uncertain):
    # Both branches in the most recent 15 games per color, allowing ties, with no
    # conflicting choice on any newest changed-board day, as in the historical linked-account prototype.
    if uncertain or not any(v.recent for v in c.a) or not any(v.recent for v in c.b): return False
    current=decisions[c.b[0].position]
    newest=current[0].day
    return all(v.play==c.b[0].play for v in current if not v.day or v.day==newest)

def labels(c,x,observed):
    out=set()
    v=c.b[0]
    if x.check:
        out.add('check')
        if not c.fa.checks: out.add('only_board_check')
    if x.mate:
        out.add('mate')
    if x in c.change:
        out.add('take')
        if x.move[2:4]==v.play[2:4]: out.add('take_moved')
        if x.direct: out.add('take_direct')
        if x.opens: out.add('take_open')
        if x.target!=1: out.add('take_piece')
        if not x.recapture:
            out.add('no_retake')
            if x.target!=1: out.add('no_retake_piece')
        if VALUES[x.target]>VALUES[x.actor]:
            out.add('lesser')
        if len(c.change)==1:
            out.add('one_take')
            if not c.previous and not c.fb.check:
                out.add('quiet')
                if (x.direct or x.opens) and c.fa.quiet and c.fb.quiet:
                    out.add('clear_cause')
                    if not x.recapture or VALUES[x.target]>VALUES[x.actor]:
                        out.add('strict')
                        if x.target!=1: out.add('strict_piece')
                        if x.move[2:4]==v.play[2:4]: out.add('strict_moved')
    return out|({'seen_'+s for s in out} if observed else set())

def rank(c,x,obs):
    """Rank witnessed, single, unambiguous and consequential material changes first."""
    va,vb=c.a[0],c.b[0]
    return (int(x.mate), int('strict_piece' in obs),int('seen_strict' in obs),int('strict' in obs),
       int('seen_clear_cause' in obs),int('seen_take' in obs),int('clear_cause' in obs),int('take' in obs),
       int(bool(x.check)),int(bool(x.direct)),min(3,len(c.a)),min(3,len(c.b)),
       vb.count,-vb.order,-va.order,vb.reply,va.reply,x.move)
