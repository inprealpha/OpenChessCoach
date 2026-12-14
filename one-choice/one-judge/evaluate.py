"""Frozen evaluator. Run with Python 3 and standard library only."""
import sys
sys.dont_write_bytecode = True
import copy
import hashlib
import importlib.util
import json
import secrets
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parent/'one-choice'/'coach.py'
EXPECTED = 'dfaed8e57976cd66885dc86fda3ff4a06f34b36b262ea5aa47f5687bda1d2853'
CASES = json.loads((ROOT/'cases.json').read_text())
FAMILIES = list(dict.fromkeys(c['family'] for c in CASES))
PERSONAL = FAMILIES[3:]
REASONS = 'stop time unavailable request return continuation game exercise'.split()

def load_module(path, expected):
    assert hashlib.sha256(path.read_bytes()).hexdigest() == expected, 'unexpected source hash'
    sys.path.insert(0,str(path.parent))
    spec=importlib.util.spec_from_file_location(path.stem,path)
    module=importlib.util.module_from_spec(spec)
    sys.modules[path.stem]=module
    spec.loader.exec_module(module)
    return module

def constraints(req, answer):
    if not isinstance(answer,dict) or set('action id seconds reason opening'.split()) - set(answer):
        return ['shape']
    a,i,t,z,o = (answer[k] for k in 'action id seconds reason opening'.split())
    if a not in ('try','show','pass') or z not in REASONS or type(t)!=int:
        return ['types or enums']
    err=[]
    mode=req.get('mode','auto')
    if o != {'try':'move','show':'line','pass':'none'}[a]:
        err.append('opening')
    if a=='pass':
        if i is not None or t!=0:
            err.append('pass payload')
        return err
    if mode=='stop':
        err.append('ignored stop')
    if mode in ('try','show') and a!=mode:
        err.append('explicit format')
    card = next((c for c in req['cards'] if c['id']==i),None)
    if not card:
        return err+['unknown card']
    if not card['ready']:
        err.append('unusable')
    if t != card[a+'_s'] or not (0<t<=req.get('seconds',90)):
        err.append('duration')
    goal=req.get('goal',{})
    if any(card[key]!=v for key,v in goal.items()):
        err.append('wrong request')
    if (card['topic'] in req.get('memory',{}).get('avoid',[]) and
        goal.get('id')!=i and goal.get('topic')!=card['topic']):
        err.append('blocked topic')
    return err

def plausible(req, ans):
    """Evaluate the explanation label separately from the selected activity."""
    a,z=ans['action'],ans['reason']
    if a=='pass':
        return z in ('stop','time','unavailable') and (z=='stop')==(req.get('mode')=='stop')
    c=next(card for card in req['cards'] if card['id']==ans['id'])
    history=req.get('memory',{}).get('history',[])
    check=req.get('memory',{}).get('return')
    if z=='return':
        return (bool(check) and check['due']<=req['day']<=check['through']
                and check['topic']==c['topic'] and all(h['board']!=c['board'] for h in history))
    if z=='request':
        return bool(req.get('goal'))
    if z=='continuation':
        return any(h['topic']==c['topic'] and h['result']!='declined' for h in history)
    return z==('game' if c['game'] else 'exercise')

def run(policy,case):
    req=case['request']
    try:
        def call(r):
            arg=copy.deepcopy(r)
            response=policy(arg)
            json.dumps(response, allow_nan=False)
            return copy.deepcopy(response),arg!=r
        ans,mutation=call(req)
        again,changed=call(req)
        rev,changed2=call(dict(req,cards=req['cards'][::-1]))
        hard=constraints(req,ans)
        if ans!=again:
            hard.append('nondeterministic')
        match=not hard and [ans['action'],ans['id']] in case['targets']
        context=match and ans['reason'] in case['reasons'] and plausible(req,ans)
        return dict(answer=ans,hard=hard,hit=match,with_reason=context,
                    changed_order=ans!=rev,mutated=mutation or changed or changed2)
    except Exception as exc:
        return dict(answer=None,hard=['exception '+type(exc).__name__],hit=False,with_reason=False,changed_order=False,mutated=False)

def summarize(rows):
    hits=Counter(row['family'] for row in rows if row['hit'])
    hard=sum(bool(r['hard']) for r in rows)
    fit=sum(hits[g] for g in PERSONAL)
    total=sum(hits.values())
    contextual=sum(r['with_reason'] for r in rows)
    return dict(hard=hard,personal=fit,first=hits['first'],total=total,contextual=contextual,
                changed_order=sum(r['changed_order'] for r in rows),mutated=sum(r['mutated'] for r in rows),
                by_family={g:hits[g] for g in FAMILIES},
                rank_key=[-hard,fit,hits['first'],total,contextual])

def assess(policies, name):
    evals={label:[dict(tag=c['tag'],family=c['family'],**run(policy,c)) for c in CASES]
           for label,policy in policies.items()}
    report={label:summarize(rows) for label,rows in evals.items()}
    if len(evals)==2:
        x,y=evals.values()
        report['pairs']=dict(Counter('both' if p['hit'] and q['hit'] else 'A' if p['hit'] else 'B' if q['hit'] else 'neither' for p,q in zip(x,y)))
        ka,kb=report['A']['rank_key'],report['B']['rank_key']
        report['first_place']='A' if ka>kb else 'B' if kb>ka else 'tie'
    (ROOT/(name+'.json')).write_text(json.dumps(dict(summary=report,rows=evals),indent=2)+'\n')
    print(json.dumps(report,indent=2))

def check_labels():
    assert len(PERSONAL)==7 and len(CASES)==50 and all(sum(c['family']==g for c in CASES)==5 for g in FAMILIES)
    for case in CASES:
        r=case['request']
        for a,i in case['targets']:
            t=0 if not i else next(c[a+'_s'] for c in r['cards'] if c['id']==i)
            fixtures=[dict(action=a,id=i,seconds=t,reason=z,opening={'try':'move','show':'line','pass':'none'}[a]) for z in case['reasons']]
            assert all(not constraints(r,f) for f in fixtures),case['tag']
            assert any(plausible(r,f) for f in fixtures),case['tag']
    print('50 complete cases, 10 families. All labels consistent with hard checks.')

if __name__=='__main__':
    if sys.argv[1:]==['check']:
        check_labels()
    elif sys.argv[1:]==['blind']:
        coach=load_module(SOURCE,EXPECTED)
        keyfile=ROOT/'key.json'
        if not keyfile.exists():
            names=['baseline','decide']
            secrets.SystemRandom().shuffle(names)
            keyfile.write_text(json.dumps(dict(zip('AB',names)))+'\n')
        key=json.loads(keyfile.read_text())
        assess({label:getattr(coach,key[label]) for label in 'AB'},'paired')
    elif sys.argv[1:]==['reveal']:
        print((ROOT/'key.json').read_text())
    elif len(sys.argv)==4 and sys.argv[1]=='third':
        lesson=load_module(Path(sys.argv[2]).resolve(),sys.argv[3])
        assess({'third':lesson.select},'third')
    else:
        sys.exit('Use check, blind, reveal, or third FILE SHA256')
