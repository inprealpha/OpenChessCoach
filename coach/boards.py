"""Independent board checks. Requires chess==1.11.2. See METHODS.md."""
import argparse
import gzip
import json
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
import chess
import chess.syzygy
import chess.pgn
from scores import DATA, rows

QUESTIONS = {r['id']: r for r in rows('questions')}
KEYS = {r['id']: r for r in rows('key')}


def position(b):
    return ' '.join(b.fen().split()[:4])


def play(b, san):
    b = b.copy(stack=False)
    for s in san.split() if isinstance(san, str) else san:
        m = b.parse_san(s)
        assert m in b.legal_moves and b.san(m) == s, (b.fen(), s)
        b.push(m)
    return b


def start(case, line='', back=0):
    q = QUESTIONS[case]
    b = chess.Board(q['fen'])
    if back:
        assert back <= len(q['recent'])
        b = play(chess.Board(q['recentStart']), q['recent'][:-back])
    return play(b, line)


def moves(b):
    return {b.san(m) for m in b.legal_moves}


def replies(b):
    legal = list(b.legal_moves)
    king = [m for m in legal if m.from_square == b.king(b.turn)]
    counts = dict(total=len(legal), king=len(king))
    if b.move_stack:
        last = b.peek().to_square
        taken = [m for m in legal if b.is_capture(m) and
                 (m.to_square == last or b.is_en_passant(m))]
        counts.update(takeLast=len(taken), kingTakeLast=len(set(taken) & set(king)))
    return counts


def packet_bytes():
    def size(x):
        return len(json.dumps(x,separators=(',',':'),ensure_ascii=False).encode())
    packets = rows('packets')
    facts = {r['id']:r['facts'] for r in packets if 'facts' in r}
    headers = {r['id']:r['header'] for r in packets if 'header' in r}
    notes = {r['id']:r['text'] for r in rows('replies') if r['arm']=='verbatim'}
    verified = 0
    for job in rows('work'):
        case, arm = job['id'], job['arm']
        question = QUESTIONS[case]
        if case.startswith('R1'):
            if arm=='verbatim':
                assert job['packet']==0
                continue
            b = start(case)
            action = b.san(b.parse_uci(question['move']))
            packet = dict(id=int(case[-2:]))
            if arm=='brief':
                packet.update(brief=facts[case])
            else:
                packet.update(question=question['question'],side=question['side'],action=action)
                if arm=='curated':
                    packet.update(grade=headers[case]['grade'],evidence=notes[case])
                else:
                    packet.update(fen=question['fen'],recentMoves=question['recent'])
                    if arm=='lines':
                        packet.update(headers[case])
        elif case.startswith('R2'):
            packet = dict(id='c'+case[-2:],fen=question['fen'],utterance=question['question'],
                          side=question['side'],rating=None,played=question['move'])
            if 'recent' in question:
                packet.update(history=question['recent'])
            if arm=='brief':
                packet.update(brief=facts[case])
        else:
            continue
        assert size(packet)==job['packet'],(case,arm)
        verified += 1
        if arm!='lines':
            continue
        for event in job['calls']:
            back = event['back']
            b = start(case,back=back)
            line = event['line']
            query = ' '.join(([str(-back)] if back else [])+line)
            origin = b.fen()
            sequence = []
            for step in line:
                try:
                    move = b.parse_san(step)
                except ValueError:
                    response = dict(error='That step is not legal or unambiguous.',
                                    step=step,fen=b.fen(),line=sequence,
                                    legal=[b.san(m) for m in b.legal_moves])
                    break
                sequence.append(b.san(move))
                b.push(move)
            else:
                response = dict(start=origin,line=sequence,after=b.fen(),check=b.is_check(),
                                outcome=b.result(),legal=[b.san(m) for m in b.legal_moves])
                if 'pv' in event:
                    path = play(b,event['pv']).move_stack
                    response.update(example=b.variation_san(path),score_white=event['white'])
            assert len(query.encode())+size(response)==event['bytes'], (case,arm,line)
    print('Reconstructed early packets and line exchanges for',verified,'jobs')


def scripts():
    for q in rows('matched'):
        before = chess.Board(q['fen'])
        for k, item in enumerate(q['calls']):
            b = play(before, item['line'])
            if not q['answered'][k]:
                assert item['move'] not in moves(b)
                continue
            assert replies(b) == q['afterCounts'][k]
            if m := item.get('move'):
                assert replies(play(b, m)) == q['moveCounts'][k]
        for field in ['engineSearches', 'toolSearches', 'engineQuestions', 'attempts']:
            assert q['before'][field] == q['after'][field]
    for build in ['before','after']:
        print('Matched scripts', build, dict(sum((Counter(x[build]) for x in rows('matched')),Counter())))
    counts = Counter()
    for r in rows('pins'):
        b = chess.Board(r['fen'])
        for trial in r['calls']:
            q = trial['query']
            here = play(b, q.get('line', []))
            assert trial['ok'] == ('move' not in q or q['move'] in moves(here))
            if trial['ok']:
                assert replies(here) == trial['counts']
            counts['accepted' if trial['ok'] else 'refused'] += 1
    print('Pin scripts',dict(counts))
    b = play(chess.Board(rows('pins')[0]['fen']), 'd5+')
    ep = chess.Move.from_uci('c5d6')
    assert b.is_pinned(chess.WHITE, chess.C5) and b.is_pseudo_legal(ep) and not b.is_legal(ep)
    assert set(b.checkers()) == {chess.C7} and chess.D6 in b.pin(chess.WHITE,chess.C5)
    assert set(b.attackers(chess.BLACK,chess.E7)) == {chess.C7}


def traces():
    lines = 0
    for case,q in QUESTIONS.items():
        b = start(case)
        assert b.is_valid() and (not q['move'] or b.parse_uci(q['move']) in b.legal_moves)
        if 'recentStart' in q:
            assert position(play(chess.Board(q['recentStart']), q['recent'])) == position(b)
        for line in KEYS[case]['lines']:
            play(b,line)
            lines += 1
        for line in KEYS[case].get('priorLines', []):
            start(case,line,KEYS[case]['rewind'])
            lines += 1
    print('Verified roots',len(QUESTIONS),'and reference lines',lines)
    paths = plies = 0
    for record in rows('engine'):
        for _,_,pv in record['lines']:
            b = chess.Board(record['fen'])
            assert b.is_valid()
            paths += 1
            for uci in pv.split():
                b.push_uci(uci)
                plies += 1
    print('Engine snapshots',len(rows('engine')),'paths',paths,'plies',plies)
    noncanonical = []
    worlds = examples = scouts = 0
    for w in rows('work'):
        for call in w['calls']:
            if call.get('kind') == 'test':
                lines = call.get('worlds',[[]])
                assert call['ok'] == (lines[0]==[])
                assert len(call.get('observed',[])) == (len(lines) if call['ok'] else 0)
                assert sum('scout' in w for w in call.get('observed',[])) == call['searches']
                for line,obs in zip(lines,call.get('observed',[])):
                    assert obs['via']==line
                    worlds += 1
                    b = start(w['id'],line)
                    if not obs['move']:
                        continue
                    selected = play(b,obs['move'])
                    assert selected.legal_moves.count()==obs['legal']
                    for reply in obs['examples']:
                        examples += 1
                        play(selected,reply)
                    if 'scout' in obs:
                        scouts += 1
                        play(selected,obs['scout']['pv'])
                continue
            b = start(w['id'], back=call.get('back',0))
            q = call.get('query', call)
            line = list(q.get('line', []))
            if 'move' in q:
                line.append(q['move'])
            try:
                if call.get('kind') == 'inspect' and len(line)>8:
                    raise ValueError('over the inspection limit')
                for t in line:
                    m = b.parse_san(t)
                    if b.san(m)!=t:
                        noncanonical.append((w['id'],w['arm'],t,b.san(m)))
                    b.push(m)
            except ValueError:
                assert not call['ok']
                continue
            assert call['ok']
            if call.get('pv'):
                play(b, call['pv'])
    assert noncanonical == [('R3-02','counts','Bxh2+','Bh2+')]
    print('Noncanonical accepted spelling',noncanonical)
    print('Round 2 structured test positions',worlds,'examples',examples,'scouts',scouts)


def proof_points():
    assert moves(start('R1-03')) == {'Bxf6','gxf6','Kh8'}
    assert all(start('R1-03',m+' Qh7#').is_checkmate() for m in moves(start('R1-03')))
    assert 'Qh7#' not in moves(start('R1-03','g6 Nf6+ Bxf6',2))
    b = start('R1-03','Nd7 Nf6+ Nxf6',2)
    assert 'Qh7+' in moves(b) and chess.F6 in b.attackers(chess.BLACK,chess.H7)
    assert 'Rxf3' not in moves(start('R1-02','axb4 exf3 Qxf3',2))
    assert 'Rxf3' in moves(start('R1-02','axb4 exf3 Qxf3'))
    assert moves(start('R1-04','Kh1 Nxg3+')) == {'hxg3'}
    assert moves(start('R1-04','Kh1 Nxg3+ hxg3 Qh6+')) == {'Bh3'}
    assert position(start('R1-06','Nxd5')) == position(start('R2-09'))
    assert position(start('R2-04','Ke7')) == position(start('R3-10'))
    assert {m for m in moves(start('R2-03')) if 'xb5' in m} == {'Nxb5','cxb5'}
    for line, expected in [('cxb5 cxb5 Nxb5', [1,0,0]),('Nxb5 cxb5 cxb5',[2,-1,0]),
                           ('Bxh7+ Kxh7 Ng5+ Bxg5 Qh5+ Bh6 Bxh6 gxh6 Re3 Qg5',[1,-1,-1])]:
        b = start('R2-05' if line.startswith('B') else 'R2-03',line)
        assert [len(b.pieces(t,chess.WHITE))-len(b.pieces(t,chess.BLACK)) for t in
                [chess.PAWN,chess.KNIGHT,chess.BISHOP]] == expected
    b = start('R2-08')
    assert set(b.attackers(chess.BLACK,chess.G6)) == {chess.F7}
    assert 'Kg6' not in moves(b) and 'fxe6' in moves(play(b,'Kg5'))
    assert start('R2-10','h7').is_stalemate()
    assert chess.D3 in chess.SquareSet(chess.BB_LIGHT_SQUARES)
    assert chess.H8 in chess.SquareSet(chess.BB_DARK_SQUARES)
    assert moves(start('R2-12','Qe1+')) == {'Kh2'}
    assert moves(start('R2-12','Qe1+ Kh2 Qh4+')) == {'Kg1'}
    assert start('R2-12',KEYS['R2-12']['lines'][-1]).is_repetition(3)
    a, b = start('R3-07','d5+'), start('R3-13','d5+')
    assert replies(a)==dict(total=5,king=5,takeLast=0,kingTakeLast=0)
    assert replies(b)==dict(total=5,king=4,takeLast=1,kingTakeLast=0)
    c = play(b,'exd6')
    assert not c.piece_at(chess.D5) and c.piece_at(chess.D6).symbol()=='P'
    b = start('R3-14','c5')
    assert chess.E5 in b.attacks(chess.D4)
    assert b.piece_at(chess.E5).symbol()=='P'
    assert not any(m.from_square==chess.D4 and m.to_square==chess.E5 for m in b.legal_moves)
    b = start('R3-09','Nxe4 Nxe4 d5 Bd3 dxe4 Bxe4')
    assert all(len(b.pieces(p,chess.WHITE))==len(b.pieces(p,chess.BLACK)) for p in chess.PIECE_TYPES)
    b = start('R4-01','Nbd2 Ng4')
    assert set(b.attackers(chess.WHITE,chess.F2))=={chess.G1}
    assert set(b.attackers(chess.BLACK,chess.F2))=={chess.A7,chess.G4}
    assert 'Kxf2' not in moves(play(b,'a3 Nxf2'))
    b = start('R4-02','Bxc3+ bxc3')
    assert chess.D4 in b.attacks(chess.C3)
    assert not (b.pieces(chess.PAWN,chess.WHITE) & chess.BB_FILES[1])
    assert len(b.pieces(chess.BISHOP,chess.WHITE))==2
    b = start('R4-04','Rxc1+ Kxc1')
    assert chess.D5 in b.attacks(chess.E4) and chess.E5 in b.attacks(chess.G7)
    assert chess.D5 in chess.SquareSet(chess.BB_LIGHT_SQUARES)
    assert chess.G7 in chess.SquareSet(chess.BB_DARK_SQUARES)
    b = start('R4-07','f5')
    ep = chess.Move.from_uci('g5f6')
    assert b.ep_square==chess.F6 and b.is_pseudo_legal(ep) and not b.is_legal(ep)
    assert b.is_en_passant(ep) and not b.is_check()
    b.remove_piece_at(chess.F5)
    b.remove_piece_at(chess.G5)
    b.set_piece_at(chess.F6,chess.Piece.from_symbol('P'))
    assert set(b.checkers())=={chess.A5}
    assert {'Nb5','Bb5'} <= moves(start('R4-09'))
    assert 'Nxb5' in moves(start('R4-09','O-O-O b5'))
    assert 'Bxb5' in moves(start('R4-09','O-O-O b5 Nxb5 axb5'))
    b = start('R4-10','h5 a5 h4 Ke4 h3 Kf3 h2')
    assert not b.queens and len(b.piece_map())==len(play(b,'Kf4 h1=Q').piece_map())==4
    origin = 'Nxd5 Nxd5 Bxd8 Bb4+'
    assert moves(start('R4-13',origin)) == {'Qd2'}
    assert moves(start('R4-13',origin+' Qd2 Bxd2+')) == {'Kd1','Kxd2'}
    b = start('R4-13',origin+' Qd2 Bxd2+ Kxd2 Kxd8')
    assert [len(b.pieces(p,chess.WHITE))-len(b.pieces(p,chess.BLACK))
            for p in chess.PIECE_TYPES] == [1,-1,0,0,0,0]
    assert start('R4-14','c8=Q').is_stalemate()
    assert moves(start('R4-14','c8=R')) == {'Ka6'} and start('R4-14','c8=R Ka6 Ra8#').is_checkmate()
    print('Decision, exchange, pin, rule and mate checks passed')


def material():
    found = Counter()
    for x in rows('material'):
        found['included'] += 1
        b = chess.Board(x['fen'])
        side = b.turn
        def balance():
            return Counter({chess.piece_name(t):len(b.pieces(t,side))-len(b.pieces(t,not side))
                            for t in chess.PIECE_TYPES})
        initial = balance()
        promotions = captures = 0
        for u in x['prefix'].split():
            m = b.parse_uci(u)
            promotions += bool(m.promotion)
            captures += b.is_capture(m)
            b.push(m)
        net = balance()
        net.subtract(initial)
        # Cancel like roles, then trade remaining opposite minor pieces at equal value.
        a, c = net['knight'], net['bishop']
        if a*c < 0:
            offset = min(abs(a),abs(c)) * (1 if a>0 else -1)
            net['knight'] -= offset
            net['bishop'] += offset
        assert [Counter(v) for v in x['after']] == [+net,-net]
        found['changed roles'] += x['before'] != x['after']
        found['promotion'] += bool(promotions)
        found['promotion without capture'] += bool(promotions) and not captures
    print('Selected material records',dict(found))


def nf6():
    tally = Counter()
    branches = next_moves = 0
    test = chess.Move.from_uci('g7f6')
    for row in rows('nf6'):
        b = chess.Board(row['fen'])
        assert b.is_check() and b.is_pseudo_legal(test)
        result = {}
        for move in list(b.legal_moves):
            b.push(move)
            replies = list(b.legal_moves)
            branches += 1
            next_moves += len(replies)
            result[move] = bool([m for m in replies if b.san(m).endswith('#')])
            b.pop()
        if test in result:
            kind = 'mate' if result[test] else 'legal'
        else:
            kind = 'pin' if b.is_pinned(b.turn, chess.G7) else 'second_check'
            if kind == 'second_check':
                assert len(b.checkers()) > 1
        assert kind == row['label'] and all(result.values()) == (kind!='legal')
        tally[kind] += 1
    print('Nf6+ family',dict(tally), 'replies',branches, 'following legal choices',next_moves)


def scan(root,second_rules):
    audit = []
    roots = {k:position(start(k)) for k in QUESTIONS}
    count = Counter()
    with (root/'packages/shared/test/fixtures/lichess-games.pgn').open(encoding='utf-8') as f:
        while (game := chess.pgn.read_game(f)):
            assert not game.errors
            b = game.board()
            count['games'] += 1
            visited = {position(b)}
            for m in game.mainline_moves():
                b.push(m)
                visited.add(position(b))
            count.update(k for k,v in roots.items() if v in visited)
    print('Fixture games containing question roots',dict(count))
    count = Counter()
    seen = set()
    multi = Counter()
    alternatives = {name:Counter() for name in ['any taker','by king or other','conservative','exact source']}
    for name in ['puzzles', 'theme-puzzles']:
        puzzles = json.loads((root/'data'/(name+'.json')).read_text(encoding='utf-8'))['puzzles']
        for p in puzzles:
            count['puzzles'] += 1
            b = chess.Board(p['fen'])
            line = p['moves']
            for j,uci in enumerate(line):
                m = b.parse_uci(uci)
                san = b.san(m)
                b.push(m)
                if j%2 != 1 or b.is_game_over():
                    continue
                count['nonterminal'] += 1
                item = dict(fen=b.fen())
                audit.append(item)
                target = m.to_square
                if b.piece_type_at(target)!=chess.KING:
                    options=[]
                    origins=[]
                    king = b.king(b.turn)
                    local = replies(b)
                    for sq in b.attackers(b.turn,target):
                        if b.piece_type_at(sq)==chess.PAWN and chess.square_rank(target) in (0,7):
                            continue
                        capture=chess.Move(sq,target)
                        origins.append(sq)
                        options.append(b.is_legal(capture))
                        if j==1 and san=='Nf6+' and capture.uci()=='g7f6' and b.piece_type_at(sq)==chess.PAWN:
                            seen.add(b.fen())
                    if options:
                        item.update(origins=[chess.square_name(o) for o in origins],
                                    target=chess.square_name(target),valid=options)
                        # On this archive there are no additional promotions or en passant
                        # recaptures in the probed positions. Never assume this in general.
                        assert sum(options)==local['takeLast']
                        assert sum(ok for ok, origin in zip(options,origins) if origin==king)==local['kingTakeLast']
                    other_count = sum(sq!=king for sq in origins)
                    witnesses = {m.from_square for m in b.legal_moves if m.to_square==target}
                    for ok,origin in zip(options,origins):
                        is_king = origin==king
                        legal_group = local['kingTakeLast'] if is_king else local['takeLast']-local['kingTakeLast']
                        size = 1 if is_king else other_count
                        choices = [local['takeLast']>0,legal_group>0,
                                   bool(legal_group) if legal_group in (0,size) else None,
                                   origin in witnesses]
                        for key,answer in zip(alternatives,choices):
                            result = 'abstain' if answer is None else 'correct' if answer==ok else 'false yes' if answer else 'false no'
                            alternatives[key][result] += 1
                    count['probes'] += len(options)
                    count['legal'] += sum(options)
                    count['illegal'] += options.count(False)
                    count['coexists'] += options.count(False) if any(options) else 0
                if j+2 >= len(line):
                    continue
                a=b.copy(stack=False)
                a.push_uci(line[j+1])
                a.push_uci(line[j+2])
                if not a.is_checkmate():
                    continue
                multi['examples'] += 1
                if b.legal_moves.count()<=1:
                    continue
                multi['multiple defenses'] += 1
                endings=[]
                item['mates'] = {}
                for defence in list(b.legal_moves):
                    b.push(defence)
                    endings.append({reply.uci() for reply in b.legal_moves if b.san(reply).endswith('#')})
                    item['mates'][defence.uci()] = sorted(endings[-1])
                    b.pop()
                assert all(endings)
                common = set.intersection(*endings)
                multi['defenses'] += len(endings)
                multi['listed fails'] += sum(line[j+2] not in v for v in endings)
                multi['listed works throughout'] += line[j+2] in common
                multi['no single finish'] += not common
    assert seen=={r['fen'] for r in rows('nf6')}
    print('Independent checkout scan',dict(count),dict(multi))
    for key,row in alternatives.items():
        print('Recapture decision',key,dict(row))
    if second_rules:
        import sys
        sys.stdout.flush()
        subprocess.run(['node',str(Path(__file__).with_name('witness.mjs')),str(root)],
                       input=json.dumps(audit),text=True,check=True)


def independent_probes():
    """Compare first-listed moves only, without treating either search as truth."""
    app = {chess.Board(r['fen']).fen():r['lines'] for r in rows('engine') if r['pv']==5}
    assert len(app)==216
    ranks, differences = Counter(), []
    overlap = defaultdict(list)
    queries = paths = plies = 0
    with gzip.open(DATA/'probes.jsonl.gz','rt',encoding='utf-8') as fp:
        for r in map(json.loads,fp):
            b = start(r['id'],r['line'])
            queries += 1
            for depth,score,path in r['paths']:
                paths += 1
                assert depth>0 and set(score) in ({'cp'},{'mate'})
                sequence = path.split()
                if 'restrict' in r:
                    assert b.san(b.parse_uci(sequence[0])) in r['restrict']
                leaf = b.copy(stack=False)
                for m in sequence:
                    leaf.push_uci(m)
                    plies += 1
            if r['id'][1]=='2' or b.fen() not in app:
                continue
            assert 'restrict' not in r
            lines = app[b.fen()]
            choices = [s.split()[0] for _,_,s in lines]
            other = r['paths'][0][2].split()[0]
            rank = choices.index(other)+1 if other in choices else None
            ranks[rank] += 1
            overlap[b.fen()].append((choices[0],other))
            if rank and rank>1:
                differences.append(lines[0][1]['cp']-lines[rank-1][1]['cp'])
    print('Independent search snapshots',queries,'paths',paths,'plies',plies)
    print('Rank of independent first choice on app list',dict(ranks),
          'different and within ten centipawns',sum(d<=10 for d in differences))
    for label,i in [('first',0),('last',-1)]:
        print('Different first choices using',label,'probe per FEN',
              sum(group[i][0]!=group[i][1] for group in overlap.values()),'of',len(overlap))
    return overlap


def check_wdl(paths,overlap):
    table = chess.syzygy.Tablebase()
    for path in paths:
        table.add_directory(str(path))
    def result(b):
        return table.probe_wdl(b)*(1 if b.turn else -1)
    # First value from each original FEN. Following values correspond to line
    # endpoints in key.jsonl, from White's perspective.
    tests={'R2-04':[0,0,2,0], 'R2-10':[0,0,0,2], 'R2-11':[0,0,0,2,2,0,0],
           'R3-03':[0,0,2,0], 'R3-08':[-2,0,-2], 'R3-10':[2,0,2,2],
           'R4-10':[0,0,-2,0], 'R4-14':[2,0,2,0,0], 'R4-16':[0,0,2,2]}
    for k,expected in tests.items():
        outcomes = [result(start(k,line)) for line in ['']+KEYS[k]['lines']]
        assert outcomes==expected,(k,outcomes)
    for k,line,valid in [('R2-04','',{'Kd7'}),('R2-04','Kd7 e5',{'Ke7'}),
                         ('R3-10','e5',{'Kd7'}),('R4-10','h5 a5 h4',{'Ke4','a6+'})]:
        b = start(k,line)
        assert {s for s in moves(b) if result(play(b,s))==0}==valid
    # The candidates use a different branch from the key on R4-16.
    for line in ['Rxe7+ Kxe7 Ke5 Kf7 f6 Kf8 Ke6 Ke8','Rxe7+ Kxe7 Ke5 Kf7 f6 Kf8']:
        assert result(start('R4-16',line))==0
    different = 0
    for fen,group in overlap.items():
        b = chess.Board(fen)
        if len(b.piece_map())>5:
            continue
        for first,second in group:
            if first==second:
                continue
            different += 1
            for u in [first,second]:
                after = b.copy()
                after.push_uci(u)
                assert result(after)==0
    assert different==3
    print('Small endgames with different top choices and both draw',different)
    table.close()
    print('Syzygy root and endpoint checks',sum(map(len,tests.values())), 'across',len(tests),'questions')


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Run without -O to keep the checks enabled.')
    parser = argparse.ArgumentParser()
    parser.add_argument('--wdl', nargs='+', type=Path)
    parser.add_argument('--app',type=Path)
    parser.add_argument('--second-rules',action='store_true')
    args = parser.parse_args()
    if args.second_rules and not args.app:
        parser.error('Use --app together with --second-rules')
    traces()
    packet_bytes()
    proof_points()
    nf6()
    material()
    scripts()
    overlap = independent_probes()
    if args.wdl:
        check_wdl(args.wdl,overlap)
    if args.app:
        scan(args.app,args.second_rules)
