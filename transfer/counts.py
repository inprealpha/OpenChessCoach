"""Summarize card-level observations using only Python's standard library."""
from pathlib import Path
from collections import Counter
import json
path = Path(__file__).with_name('cases.jsonl')
if not path.is_file(): path = path.with_name('diagrams.jsonl')
rows=[json.loads(s) for s in path.read_text().splitlines()]
def summary(name, data):
    print('\n'+name)
    n=len(data)
    print('Exercises',n,'of which the game followed the costly branch',sum(r['actualMistake']for r in data))
    for key in ('rules','blind','aware'):
        entries=[r[key] for r in data]
        full=sum(x['full']for x in entries)
        proof=sum(x['reason']=='proof'for x in entries)
        alternate=0
        for r in data:
            _,q,_,reply,_=r['line'].split()
            if r[key]['full']and r[key]['moves'][:2]!=[q,reply]:
                alternate+=1
        print(key,'proof',proof,'full',full,'including other setup or reply',alternate)
    print('Same replacement on the other board',dict(Counter(r['sameRepair']for r in data)))
    a,b,c,d,e=[sum(map(bool,x))for x in zip(*(r['alarms']for r in data))]
    print('Usual contrast, ignoring plan',a,'risky +',n-b,'safe =',a+n-b,'of',2*n)
    print('Usual contrast, playing plan',c,'risky +',n-d,'safe =',c+n-d,'of',2*n)
    print('Fixed setup, ignoring proposal',a,'risky +',n-a,'safe =',n,'of',2*n)
    print('Fixed setup, playing proposal',c,'risky +',n-e,'safe =',c+n-e,'of',2*n)
    print('Board facts without engine',sum(r['rulesFeedback']!='withhold'for r in data))
    print('Feedback with optional engine',dict(Counter(r['feedback']['kind']for r in data)))
    print('Requested additional roots',sum(r['extraRoots']for r in data))
    print('Paired blind and informed passes',dict(Counter((r['blind']['full'],r['aware']['full'])for r in data)))
summary('First 96 games',[r for r in rows if r['n']<=96])
summary('Next 160 games',[r for r in rows if r['n']>96])
summary('All 256 games',rows)

also=[json.loads(s)for s in Path(__file__).with_name('alternatives.jsonl').read_text().splitlines()]
print('\nOther accepted submissions',len(also),'on',len({r['n']for r in also}),'different cards')
print('Different setup or reply',sum(r['differentProof']for r in also))
print('Board facts without engine',sum(r['rulesFeedback']!='withhold'for r in also))
print('Feedback with optional engine',dict(Counter(r['feedback']['kind']for r in also)))
print('Requested additional roots',sum(r['extraRoots']for r in also))
