"""Retrospective, manually routed rules experiment. No engine evaluations or model calls."""
from collections import Counter
import chess
from scores import rows, table

sq = chess.square_name


def after(b, move):
    result = b.copy()
    result.push(move)
    return result


def name(b, origin):
    return chess.piece_name(b.piece_type_at(origin))+' on '+sq(origin)


def unique(items):
    item, = items
    return item


def forced(b, remaining, repeat=False, exclude=None):
    """Find one proof. Every attacking move checks and every defense must be unique."""
    for move in sorted(b.legal_moves, key=b.san):
        if b.san(move)==exclude or not b.gives_check(move):
            continue
        child = after(b,move)
        complete = child.is_repetition(3) if repeat else child.is_checkmate()
        if complete:
            return [move]
        if remaining<=1 or child.legal_moves.count()!=1:
            continue
        response = unique(child.legal_moves)
        if repeat and response.from_square!=child.king(child.turn):
            continue
        tail = forced(after(child,response),remaining-1,repeat)
        if tail:
            return [move,response]+tail
    return None


def spell(b,line):
    b = b.copy()
    names = []
    for m in line:
        names.append(b.san(m))
        b.push(m)
    return ' '.join(names)


def local(b, played, operation, arg):
    if operation=='king':
        dest = chess.parse_square(arg)
        who = unique(b.attackers(not b.turn,dest))
        candidate = chess.Move(b.king(b.turn),dest)
        assert b.is_pseudo_legal(candidate) and not b.is_legal(candidate)
        assert b.is_pinned(not b.turn,who)
        return (f'The {name(b,who)} is pinned and is the only piece attacking {arg}. Even a pinned piece '
                f'counts when you move your king, so K{arg} is illegal.')
    assert played in b.legal_moves
    at = after(b,played)
    if operation=='castle':
        a,z = played.from_square,played.to_square
        other = chess.parse_square(arg)
        assert b.is_castling(played) and b.is_attacked_by(not b.turn,other)
        path = [a,(a+z)//2,z]
        assert other not in path and not any(b.is_attacked_by(not b.turn,s) for s in path)
        return (f'Castling is legal. The castling right is intact and the path is clear. The king uses '
                f'{" → ".join(map(sq,path))}. All three squares are safe. An attack on {arg} '
                'doesn’t matter because the king never uses it.')
    side = at.turn
    king = at.king(side)
    if operation=='checkmate':
        assert at.is_checkmate()
        checker = unique(at.checkers())
        capture = chess.Move(chess.parse_square(arg),checker)
        assert at.is_pseudo_legal(capture) and not at.is_legal(capture)
        exposed = after(at,capture)
        pin = unique(exposed.attackers(not side,king))
        assert at.is_pinned(side,capture.from_square)
        return (f'The {name(at,checker)} gives check. The {name(exposed,pin)} pins your '
                f'{name(at,capture.from_square)} to the king on {sq(king)}. Taking the checker '
                'would expose your king. There is no legal reply, so it’s mate.')
    assert operation=='en_passant'
    move = unique(m for m in at.generate_pseudo_legal_ep() if sq(m.from_square).startswith(arg))
    assert at.ep_square==move.to_square
    removed = sq(played.to_square)
    origin,dest = sq(move.from_square),sq(move.to_square)
    test = after(at,move)  # hypothetical placement only, even on the illegal branch
    assert test.piece_at(played.to_square) is None
    attackers = test.attackers(not side,king)
    if at.is_legal(move):
        assert at.is_check() and not attackers
        return (f'Your king can stay put. You can take en passant now. Your pawn moves from {origin} '
                f'to {dest}, removing the checking pawn from {removed} and ending the check.')
    threat = unique(attackers)
    text = (f'The timing is right, but en passant is illegal. Moving from {origin} to {dest} '
            f'and removing the pawn from {removed} would expose your king on {sq(king)} '
            f'to the {name(test,threat)}.')
    legal = list(at.legal_moves)
    if legal and all(m.from_square==king for m in legal):
        text += ' All legal replies move the king. They are '+', '.join(sorted(map(at.san,legal)))+'.'
    return text


def forcing(b, played, operation, arg):
    if operation=='repetition':
        line = forced(b,5,repeat=True)
        assert line
        return (f'You can force a draw. Try {spell(b,line)}. Each check leaves only that king '
                'move, so the queen cannot block. The last check reaches threefold repetition.')
    assert played in b.legal_moves
    at = after(b,played)
    if operation=='checking_mate':
        assert at.parse_san(arg) in at.legal_moves
        line = forced(at,3,exclude=arg)
        assert line and len(line)>=3
        first_reply = line[1]
        destination = first_reply.to_square
        pawn = name(after(at,line[0]),first_reply.from_square)
        assert pawn.startswith('pawn') and at.is_capture(line[0])
        return (f'Instead of {arg}, there is {spell(at,line)}. The first check pulls the '
                f'{pawn} to {sq(destination)}. Every reply to those checks is forced.')
    if operation=='flight':
        threat = unique(m for m in at.legal_moves if after(at,m).is_checkmate())
        checker = unique(at.attackers(at.turn,played.from_square))
        for m in sorted(b.legal_moves,key=b.san):
            if not (sq(m.from_square).startswith(arg) and b.piece_type_at(m.from_square)==chess.PAWN):
                continue
            alt = after(b,m)
            if threat not in alt.legal_moves or any(after(alt,r).is_checkmate() for r in alt.legal_moves):
                continue
            check = after(alt,threat)
            escapes = [r for r in check.legal_moves if r.from_square==check.king(check.turn)]
            if escapes:
                return (f'{b.san(played)} allows {at.san(threat)}. The {name(at,checker)} covers '
                        f'{sq(played.from_square)}. Instead, {b.san(m)} stops the immediate mate. '
                        f'Against {alt.san(threat)} your king has {check.san(escapes[0])}.')
        raise AssertionError('No escape witness')
    assert operation=='stalemate' and at.is_stalemate()
    king = at.king(at.turn)
    blocked = dict()
    for to in sorted(at.attacks(king)):
        assert at.piece_at(to) is None
        for attacker in at.attackers(not at.turn,to):
            blocked.setdefault(name(at,attacker),[]).append(sq(to))
    covered = '. '.join('The '+piece+' covers '+', '.join(squares)
                        for piece,squares in blocked.items())
    text = (f'{b.san(played)} draws by stalemate. The king on {sq(king)} is outside check '
            f'but there are no legal moves. {covered}.')
    if not played.promotion:
        alternative = forced(b,1)
        assert alternative
        return text+f' Instead, {spell(b,alternative)} wins immediately.'
    for m in b.legal_moves:
        if not (m.from_square==played.from_square and m.to_square==played.to_square and m!=played):
            continue
        alt = after(b,m)
        if alt.legal_moves.count()!=1:
            continue
        only = unique(alt.legal_moves)
        finish = forced(after(alt,only),1)
        if finish:
            return text+f' Try {b.san(m)}. The only reply is {alt.san(only)}, then {spell(after(alt,only),finish)} is mate.'
    raise AssertionError('No forced mate after an alternative promotion')


def generate():
    questions = {q['id']:q for q in rows('questions')}
    routes = table('coverage')
    assert list(questions)==[x['id'] for x in routes]
    print('Hand-coded routes',dict(Counter(x['route'] for x in routes)))
    outputs = []
    for entry in routes:
        mode = entry['route']
        if mode not in {'local','forcing'}:
            continue
        q = questions[entry['id']]
        b = chess.Board(q['fen'])
        played = b.parse_uci(q['move']) if q['move'] else None
        arg = entry['argument']
        if arg and len(arg)>1:
            assert arg in q['question']
        method = local if mode=='local' else forcing
        text = method(b,played,entry['operation'],arg)
        outputs.append(dict(id=q['id'],text=text))
    return outputs


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Run without -O to keep the checks enabled.')
    generated = generate()
    for item in generated:
        print(item['id'],item['text'])
    assert generated==rows('direct')
    later = {x['id'] for x in generated if x['id'][1] in '34'}
    jobs = [x for x in rows('work') if x['id'] in later and x['arm']=='base']
    votes = [r for r in table('ratings') if r['id'] in later and r['arm']=='base']
    assert len(votes)==32 and all(r['resolved']=='1' and r['error']==r['spoiler']=='0' for r in votes)
    print('Later baseline votes',len(votes),'initial keys',sum(len(set(w['initial'])) for w in jobs),
          'new keys',sum(len({k for c in w['calls'] for k in c['keys']} - set(w['initial'])) for w in jobs))
    print('Later baseline jobs',len(jobs),
          'attempts',sum(len(w['calls']) for w in jobs),
          'accepted',sum(c['ok'] for w in jobs for c in w['calls']),
          'fresh bytes',sum(w['packet']+w['guide']+sum(c['bytes'] for c in w['calls']) for w in jobs))
