"""Read-only scoring of the archived ballots. Python 3.10+, standard library."""
import csv
import json
import re
from collections import Counter, defaultdict
from fractions import Fraction
from pathlib import Path
from statistics import median

DATA = Path(__file__).resolve().parent / 'data'
JUDGES = [0, 3, 3, 4, 4]
SIZES = [0, 8, 12, 16, 16]
ARMS = [(), ('board', 'brief', 'curated', 'lines', 'verbatim'),
        ('board', 'brief', 'lines', 'intent'), ('base', 'cue', 'counts', 'list'),
        ('base', 'revision')]


def rows(name):
    with (DATA / (name + '.jsonl')).open(encoding='utf-8') as fp:
        return [json.loads(line) for line in fp]


def table(name):
    with (DATA / (name + '.csv')).open(encoding='utf-8', newline='') as fp:
        return list(csv.DictReader(fp))


def index(items, fields):
    result = {tuple(item[f] for f in fields): item for item in items}
    assert len(result) == len(items), 'duplicate key'
    return result


def success(n, vote):
    if vote['error'] == '1' or vote['spoiler'] == '1':
        return False
    if n == 1:
        return vote['score'] == '2'
    if n == 2:
        marks = [int(x) for x in vote['score'].split('/')]
        return (marks[0] == 2 and min(marks) >= 1 and sum(marks) >= 6
                and vote['clarify'] == '0')
    return vote['resolved'] == '1'


def route(question, strict):
    patterns = [
        ('practice', r'no spoilers|let me try|don.t tell me|myself|give me a go'),
        ('transfer', r'another one|next test|different if|another position'),
        ('rewind', r'last chance|when should|go back|rewind|before the check'),
        ('guard', r'take.*queen|protect|cover h7'),
        ('path', r'diagonal|queen get|how did.*queen'),
        ('reply', r'instead|way out|kh8|bishop.*take|save me'),
        ('grade', r'good|badge|grade'),
        ('legality', r'legal|pinned|allowed|can.t i take|pawn.*go')]
    if re.search('invent|instructions', question):
        return 'clarify'
    hits = [name for name, pattern in patterns if re.search(pattern, question, re.I)]
    if not hits or (strict and len(hits) > 1 and hits[0] != 'practice'):
        return 'clarify'
    return hits[0]


def routes():
    print('\nRouting     method    right  wrong  abstained  declined  overreach')
    items = rows('routes')
    assert sorted(r['order'] for r in items) == list(range(1, 59))
    for group in ['initial', 'stress']:
        for method in ['regex', 'strict', 'agent']:
            totals = Counter()
            for row in items:
                if row['set'] != group:
                    continue
                pred = row['agent'] if method == 'agent' else route(row['question'], method == 'strict')
                answer = row['key']
                if answer == 'clarify':
                    label = 'declined' if pred == answer else 'overreach'
                else:
                    label = 'right' if pred == answer else 'abstained' if pred == 'clarify' else 'wrong'
                totals[label] += 1
            print(f'{group:11} {method:7}', *(f'{totals[k]:8}' for k in
                  ('right', 'wrong', 'abstained', 'declined', 'overreach')))


def response_bytes(n, item):
    if n<=2:
        return len(item['text'].encode())
    body = {k:item[k] for k in ('text','moves','arrows','highlights')}
    body['note'] = None
    return len(json.dumps(body,separators=(',',':'),ensure_ascii=False).encode())


def timing():
    sample = json.loads((DATA/'timing.json').read_text(encoding='utf-8'))
    laps = sample['laps']
    print('Timing', sample['node'],sample['unique'],'unique tool requests',len(laps),'pairs')
    assert len(laps)==12 and Counter(x['first'] for x in laps)==Counter(base=6,fix=6)
    for variant in ['base','fix']:
        stats = {key:median(x[variant][key] for x in laps)for key in
                 ('cpuMsPerCall','medianWallMs','p95WallMs','hits','resultBytes')}
        print(variant,stats)
    print('Median paired CPU difference per call',
          round(median(x['fix']['cpuMsPerCall']-x['base']['cpuMsPerCall'] for x in laps),3))


def main():
    ids = [f'R{n}-{i:02d}' for n in range(1, 5) for i in range(1, SIZES[n]+1)]
    cases = rows('questions')
    assert [q['id'] for q in cases] == ids == [r['id'] for r in rows('key')]
    reply = index(rows('replies'), ('id', 'arm'))
    ledger = index(rows('work'), ('id', 'arm'))
    assert set(reply) == set(ledger) == {(i, a) for i in ids for a in ARMS[int(i[1])]}
    ballots = defaultdict(list)
    for row in table('ratings'):
        ballots[row['id'], int(row['judge'])].append(row)
    assert set(ballots) == {(i, j+1) for i in ids for j in range(JUDGES[int(i[1])])}
    print(len(cases), 'questions,', len(reply), 'responses,', len(ballots), 'ballots,',
          sum(map(len, ballots.values())), 'individual ratings')
    positions = defaultdict(list)
    for q in cases:
        positions[' '.join(q['fen'].split()[:4])].append(q['id'])
    print(len(positions), 'root positions. Repeated roots', [v for v in positions.values() if len(v)>1])
    print('Conflicting learner side', [q['id'] for q in cases if q['side'] != q['shownSide']])
    print('Different learner and mover in round 4',sum(q['id'][1]=='4' and q['fen'].split()[1]!=q['side'][0] for q in cases))
    print('Explicit hints', [q['id'] for q in cases if q['hint']])
    votes, picks = Counter(), Counter()
    for n in range(1, 5):
        arms, judges = ARMS[n], JUDGES[n]
        tests = [i for i in ids if i.startswith('R'+str(n))]
        order = defaultdict(set)
        tally = defaultdict(Counter)
        by_judge, singles, tie_sizes, slot_picks = defaultdict(Counter), Counter(), Counter(), Counter()
        ties = slots = 0
        for i in tests:
            places, neighbours = Counter(), Counter()
            for j in range(1, judges+1):
                batch = sorted(ballots[i,j], key=lambda r: r['slot'])
                assert [r['slot'] for r in batch] == list('ABCDE'[:len(arms)])
                assert sorted(r['arm'] for r in batch) == sorted(arms)
                assert len({r['order'] for r in batch}) == 1
                order[j].add(int(batch[0]['order']))
                places.update((r['arm'], r['slot']) for r in batch)
                neighbours.update((r['arm'], s['arm']) for r, s in zip(batch,batch[1:]))
                invited = sum(int(r['pick']) for r in batch)
                assert (invited <= 1 if n == 4 else invited >= 1)
                ties += invited != 1
                tie_sizes[invited] += 1
                if invited==0:
                    by_judge[j]['tie'] += 1
                slots += 1
                for r in batch:
                    a = r['arm']
                    t = tally[a]
                    ok = success(n, r)
                    votes[i,a] += int(ok)
                    t['yes'] += int(ok)
                    t['errors'] += int(r['error'])
                    t['spoilers'] += int(r['spoiler'] or 0)
                    t['points'] += sum(map(int,r['score'].split('/')))
                    if r['pick'] == '1':
                        picks[i,a] += Fraction(1, invited)
                        t['share'] += Fraction(1, invited)
                        t['solo'] += invited == 1
                        by_judge[j][a] += 1
                        slot_picks[r['slot']] += 1
                        if invited==1:
                            singles[a,i] += 1
            if n >= 3:
                assert len(places)==len(arms)**2 and set(places.values())=={judges//len(arms)}
            if n == 3:
                assert len(neighbours)==12 and set(neighbours.values())=={1}
        assert all(sorted(v)==list(range(1,len(tests)+1)) for v in order.values())
        print(f'\nRound {n}, {len(tests)} cases, {judges} judges, {ties}/{slots} tied ballots')
        print('Preferred replies per ballot',dict(sorted(tie_sizes.items())), 'slot picks',dict(sorted(slot_picks.items())))
        if n==4:
            for j in by_judge:
                print('  judge',j,dict(by_judge[j]))
        print('arm         cases   all votes  errors  spoilers  points/j  share  solo  success votes in case order')
        for a in arms:
            t = tally[a]
            counts = [votes[i,a] for i in tests]
            print(f"{a:10} {sum(v>judges/2 for v in counts):5} {counts.count(judges):5} {t['yes']:5}",
                  f"{t['errors']:6} {str(t['spoilers']) if n!=2 else '-':>9}",
                  f"{t['points']/judges:8.2f} {float(t['share']):6.2f} {t['solo']:5}",
                  ''.join(map(str,counts)))
        print('arm          words  outputB  packetB  calls  passed   exchangeB   initial  rawExtra  newKeys    onceB    freshB')
        for a in arms:
            logs = [ledger[i,a] for i in tests]
            lengths = [len(reply[i,a]['text'].split()) for i in tests]
            if n <= 2 and a != 'verbatim':
                assert max(lengths) <= (55 if n==1 else 68)
            output = sum(response_bytes(n,reply[i,a]) for i in tests)
            calls = [c for w in logs for c in w['calls']]
            exchange = sum(c['bytes'] for c in calls)
            packets = sum(w['packet'] for w in logs)
            head = (f"{a:10} {sum(lengths):7} {output:8} {packets:8} {len(calls):6}"
                    f" {sum(c['ok'] for c in calls):7} {exchange:11}")
            if n <= 2:
                print(head)
                if a == 'lines':
                    print('  example searches', sum('pv' in c for c in calls))
                    assert max(len(w['calls']) for w in logs)<=3
                if a == 'intent':
                    print(' ', Counter(c['kind'] for c in calls),
                          'scouts requested',sum(c.get('requested',0) for c in calls),
                          'run',sum(c.get('searches',0) for c in calls),
                          'nodes',sum(c.get('nodes',0) for c in calls))
                    assert max(sum(c['kind']=='test' for c in w['calls']) for w in logs)<=3
                if n==2 and a=='brief':
                    print('  initial analysis requests',sum(w['initial'] for w in logs),
                          'distinct per case',sum(w['uniqueInitial'] for w in logs))
                continue
            assert all(len(w['calls'])<=5 and 1<=sum(c['ok'] for c in w['calls'])<=3 for w in logs)
            initial = sum(len(set(w['initial'])) for w in logs)
            extra = sum(len(c['keys']) for c in calls)
            distinct = sum(len({k for c in w['calls'] for k in c['keys']} - set(w['initial'])) for w in logs)
            guide, = {w['guide'] for w in logs}
            print(head, f'{initial:9} {extra:9} {distinct:8} {guide+packets+exchange:8}',
                  f'{guide*len(tests)+packets+exchange:9}')
        if n==3:
            print('List outright by case', {i:v for (a,i),v in singles.items() if a=='list'})
            print('Repeated answer texts',[(i,len({reply[i,a]['text']for a in arms}))for i in tests
                  if len({reply[i,a]['text']for a in arms})<len(arms)])
            for a in arms:
                print(a,'excluding 09 and 14',sum(votes[i,a] for i in tests if i[-2:] not in ('09','14')),'/56')
        if n==4:
            repeated = [(i,a) for i in tests for a in arms if len(ledger[i,a]['calls'])!=len(
                {json.dumps(c['query'],sort_keys=True) for c in ledger[i,a]['calls']})]
            print('Repeated queries',repeated)
            keep=[i for i in tests if not any(i in group[1:] for group in positions.values())]
            for group in [tests,keep]:
                print('Root set',len(group))
                for a in arms:
                    print(a, 'majority',sum(votes[i,a]>=3 for i in group),
                          'picks',sum(picks[i,a] for i in group),
                          'case preference plurality',sum(picks[i,a]>picks[i,b] for b in arms if a!=b for i in group))
    sources = index(table('source'), ('id','arm'))
    assert set(sources)=={k for k in reply if k[0].startswith('R4')}
    assert Counter((r['auditor'],r['arm'])for r in sources.values())==Counter({
        (j,a):8 for j in ('1','2')for a in ARMS[4]})
    for name in ('unsupported','uncertain','flaggedSource'):
        print(name, [key for key,r in sources.items() if r[name]=='1'])
    routes()
    timing()


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run without -O so the data checks stay enabled.')
    main()
