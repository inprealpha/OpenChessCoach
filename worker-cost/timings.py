"""Verify timing and search comparisons from 19 compact local worker traces."""
import json
from pathlib import Path
from statistics import median
import gzip
data=json.loads(gzip.decompress(Path(__file__).with_name('timings.json.gz').read_bytes()))
def load(name):return data[name]
def anchored(key):return load(key+'.final')
def shape(d):
    return [(c['sig'],c['pv'],c.get('forced'),c['h']) for c in d['calls']]
def index(d):return {r['name']:r for r in d['results']}
def checks(d):return {r['label']:r for r in d['checks']}
def stats(seq):
    return tuple(round(v,1) for v in (min(seq),median(seq),max(seq)))
def subset(d,n):return [r['ms'] for r in d['results'] if r['count']==n]
def proof(d):
    i=index(d)
    for name in ['castle','guard','bishop','knight']:
        assert i[name]['count']==7 and i[name]['out'].startswith('accepted:proof:') and i[name+'-repeat']['count']==0 and i[name]['out']==i[name+'-repeat']['out']
        assert i[name+'-suggested']['count']==0 and i[name+'-suggested']['out'].startswith('accepted:repair:')
        assert i[name+'-original']['count']==0 and i[name+'-original']['out'].startswith('rejected:still-costly:')
    assert i['castle-alt']['count']==1 and i['castle-alt']['out'].startswith('accepted:repair:')
    assert i['bishop-alt']['count']==1 and i['bishop-alt']['out'].startswith('accepted:repair:')
    assert i['knight-badreply']['count']==1 and i['knight-badreply']['out']=='rejected:reply'
    assert all(s['fresh'] and s['threads']==1 and s['nodes']>=150000 for s in d['seq'] if s['command'].startswith('go nodes '))
    assert len(shape(d))==32
    assert shape(d)==shape(single)
    print('ready',d['startup'],'cold',round(d['startup']+i['castle']['ms'],1),'new',subset(d,7),'repeat',[r['ms'] for r in i.values() if r['name'].endswith('-repeat')],'1 more',subset(d,1))
single=load('chromium.single.proofs.s1')
for b in ['chromium.prod','chromium.prodplain','webkit.prod']:
    print(b)
    proof(anchored(b+'.proofs'))
alts=anchored('chromium.prod.alternatives')
assert shape(alts)==shape(load('chromium.single.alternatives.27079'))
print('alts 6',subset(alts,6),'alts 1',subset(alts,1),'alts 2',subset(alts,2))
for b in ['chromium.prod','webkit.prod']:
    aborts=anchored(b+'.aborts')
    c=checks(aborts); i=index(aborts)
    assert c['abort-queued']['go']==0 and c['abort-queued']['stops']==0 and c['normal-unharmed']['allLegal']
    assert c['pre-aborted']['go']==0
    for branch,n in [('first',7),('second',6)]:
        stop=c['abort-'+branch]
        assert stop['result']=='cancelled' and stop['depth']==10 and stop['lines']==5
        ir=i['restart-'+branch]
        assert ir['count']==n and index(single)['castle']['sig'].endswith(ir['sig']) and i['repeat-'+branch]['count']==0
    print('aborts',b,[(k,v.get('ms')) for k,v in c.items() if k.startswith('abort-')])
for b in ['chromium.prod','chromium.prodplain']:
    d=anchored(b+'.traffic'); c=checks(d)['interleaved-normal'];i=index(d)
    assert c['lines']==5 and c['depth']==10 and c['playValid']
    assert i['interleaved']['sig']==i['again-after-normal']['sig']==index(single)['castle']['sig']
    if b.endswith('prodplain'):
        assert c['first']==c['top']
        assert i['normal-after-proof']['out']==i['normal-after-proof-clear']['out']
    else:
        assert all(s['threads']==(1 if s['command'].startswith('go nodes ') else 2) for s in d['seq'])
    print('interleave',b,c)
stop=anchored('chromium.prod.stopTest')
assert checks(stop)['stop-result']['status']=='cancelled'
assert index(stop)['global-stop-retry']['count']==7 and index(stop)['global-stop-retry']['sig']==index(single)['castle']['sig']
print('stop',checks(stop))
disc=anchored('chromium.prodverify.discovery')
i=index(disc)
assert checks(disc)['found']['q']=='d7d5'
assert all(r['count']==0 for r in disc['results'][1:])
print('discovery',[(r['name'],r['ms'],r['go']) for r in disc['results']])

for k,n in [('chromium.prod.stress',12),('chromium.multi.stress',6)]:
    d=anchored(k)
    out=checks(d)['stress']['out']
    assert len(set(out))==1 and len(out)==n
    print(k,len(out),'cycles')
a,b=[load('chromium.multi.alternatives.'+k)['calls'] for k in ('19716','23337')]
assert len(a)==len(b)==45
assert all((i.get('forced'),i['h'])==(j.get('forced'),j['h']) for i,j in zip(a,b))
same=sum(i['sig'].split('/')[1]==j['sig'].split('/')[1] for i,j in zip(a,b))
both=sum(i['sig']==j['sig'] for i,j in zip(a,b))
assert (same,both)==(7,2)
print('Two-thread searches, same score, same move plus score and depth',len(a),same,both)
c=checks(load('chromium.prod.traffic.ordinary14'))['interleaved-normal']
assert c['depth']==14 and c['lines']==5 and c['playValid']
print('Ordinary depth 14 after proof, wait and total milliseconds',c['firstToGo'],c['ms'])
for n in ('chromium.pin.stopTest.n1','chromium.prod.stopTest.final','chromium.prod.stopTest.post'):
    d=load(n)
    x=checks(d)['stop-result']
    retry=index(d)['global-stop-retry']
    print(n,'partial nodes',x['nodes'],'stop ms',x['delay'],'retry calls',retry['count'],'retry ms',retry['ms'])
    if n.endswith('n1'):
        assert retry['count']==0
    else:
        assert retry['count']==7 and x['status']=='cancelled'
        assert retry['sig']==index(single)['castle']['sig']
