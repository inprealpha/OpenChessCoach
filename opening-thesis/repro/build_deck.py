"""Produce compact offline data, with all evidence in a separate machine-readable file."""
from certify import *
from coverage import rates
from language import COPY,SHOW
from human import history
from pathlib import Path
def describe(b,line):
    x=b.copy(stack=False); names=[]
    for mv in line:
        m=chess.Move.from_uci(mv)
        assert x.is_legal(m)
        names.append(x.san(m))
        x.push(m)
    return names
def fixed_proof(item):
    proof={}
    for n in (160000,850000):
        d=details(item,n,root=True)
        # Require explicit evaluations of the top and alternative, including any forced counter.
        if not d or not d['parent']:raise ValueError(f'Missing fixed-node record {n} for {item}')
        assert d['a_top'] or d['alt'] is not None
        assert d['p_top'] or d['reply'] is not None
        proof[str(n)]=dict(usualGap=d['cost'],changedGap=d['swing'],alternativeGap=d['alt_cost'],counterGap=d['reply_cost'],
                           best=d['bad'][1][0],reply=d['x_m'][1][0],usualScore=d['good'][0],afterUsual=-d['g_m'][0],
                           changedScore=d['bad'][0],afterHabit=-d['x_m'][0],depths=[d[q][2] for q in ['good','g_m','bad','x_m']])
        if d['cost']>45 or d['swing']<65 or d['alt_cost']>45 or d['reply_cost']>15:
            raise ValueError(f'Unstable fixed-node contrast {n} {item} {proof[str(n)]}')
    return proof
def entry(name,items,population,depth=22,extras=None):
    texts=COPY[name]
    stem=items[0]['stem']; first=items[0]['good']; side=board(first).turn
    obj=dict(key=texts['key'],side='white' if side else 'black',turn=board(first).fullmove_number,prefix=history(stem),
             question=texts['question'],cue=texts['cue'],directions=[])
    proof=[]
    for j,i in enumerate(items):
        validated=freeze(i,Depth(depth))
        if not validated:raise ValueError(f'Depth {depth} not available {name}')
        positions,data,costs=validated
        if not costs['allPassed']:raise ValueError(f'Depth {depth} unstable {name} {costs}')
        fixed=fixed_proof(i)
        g=uci(stem,i['g']);x=uci(stem,i['x']);m=i['mm'];p=i['pp'];a=i['aa']
        lesson=texts['directions'][i['m']]
        changed_best=data['changed'][1][0]
        counter_best=data["afterHabit"][1][0]
        assert m!=a and m!=changed_best and x!=g
        assert positions['changed'].is_legal(chess.Move.from_uci(changed_best))
        line=dict(usualReply=g,changedReply=x,habit=m,counter=p,adjustment=a,otherSound=[] if a==changed_best else [changed_best],
                  **lesson,counts=population[j])
        alternative_proof=extras[j] if extras else {}
        for alternate in alternative_proof:
            assert alternate not in (m,a) and alternate not in line['otherSound']
            line['otherSound'].append(alternate)
        if counter_best!=p:line['otherCounters']=[counter_best]
        show={}
        for slot,san in SHOW.get((name,i['m']),{}).items():
            sequence=data[slot][1][:len(san)]
            assert describe(positions[slot],sequence)==san,(name,i['m'],slot,sequence,san)
            if slot=='afterHabit':assert sequence[0]==p
            show[slot]=sequence
        if show:line['example']=show
        obj['directions'].append(line)
        pv={k:dict(fen=positions[k].fen(),sideToMoveCp=v[0],depth=v[2],nodes=v[3],pv=v[1],san=describe(positions[k],v[1])) for k,v in data.items()}
        proof.append(dict(usualSan=describe(chess.Board(),obj['prefix']+[g,m]),changedSan=describe(chess.Board(),obj['prefix']+[x,m,p]),
                          adjustedSan=describe(chess.Board(),obj['prefix']+[x,a]),depthSearch=pv,checks=costs,nodeChecks=fixed,otherSoundChecks=alternative_proof))
    if len(items)==2:
        left,right=obj['directions']
        for u,v in [(left,right),(right,left)]:
            assert u['usualReply']==v['changedReply'] and u['habit']==v['adjustment']
    return obj,proof
def build(selection,out):
    pool=candidates()
    population_path=Path('public-counts.json')
    if not population_path.exists():population_path.write_text(json.dumps(rates(pool),separators=(',',':')))
    counts=json.loads(population_path.read_text())
    deck=dict(version=1,source='Lichess standard rated games starting before 15 January 2013 UTC, January file, CC0',cards=[])
    evidence=dict(engine='Stockfish 17.1',depth=22,depthHashMB=16,fixedNodes=[160000,850000],nodeHashMB=8,threads=1,
                  convention='Fresh game per FEN. Root and successor scores in centipawns. Loss is the decline in Lichess winning chances, with zero for the top move.',cases={})
    extras=json.loads(Path('alternatives.json').read_text()) if Path('alternatives.json').exists() else {}
    common=json.loads(Path('common.json').read_text()) if Path('common.json').exists() else {}
    for name in selection:
        same=common.get(name,{})
        alternative_list=extras.get(name,[{} for item in pool[name]])
        if same.get('accepted'):
            for j,part in enumerate(alternative_list):
                alt=same['move']
                top=Depth(22).analyse(board(pool[name][j]['bad']))[1][0]
                if top!=alt:part[alt]=same['proof'][j]
        obj,pr=entry(name,pool[name],counts[name],extras=alternative_list)
        if same.get('accepted'):
            assert all(same['move'] in row['otherSound'] for row in obj['directions'])
            obj['sharedAlternative']=same['move']
        evidence['cases'][obj['key']]=pr
        deck['cards'].append(obj)
        print(name,obj['key'],obj['turn'],len(pr),flush=True)
    out.mkdir(parents=True,exist_ok=True)
    for key,data in [('deck',deck),('proofs',evidence)]:
        (out/(key+'.json')).write_text(json.dumps(data,indent=2,allow_nan=False,ensure_ascii=False)+'\n')
if __name__=='__main__':
    if '--pilot' in sys.argv:build(['78-80'],Path('pilot'))
    else:build(json.loads(Path('selection.json').read_text()),Path('release'))
