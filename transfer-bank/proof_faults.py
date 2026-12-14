"""Regression checks for the supplied setup, legal capture, threats, and class witnesses."""
from copy import deepcopy
from pathlib import Path
import json
import bank
def fail_case(root):
    try:
        expected,_=bank.derive_root(root['source'],root['setupFen'],root['history'],root['threat'],root.get('rescue'))
        if root==expected:raise AssertionError(f"accepted tamper {root['id']}")
    except ValueError:
        pass
def test(bank_path):
    data=json.loads(Path(bank_path).read_text())
    n=0
    for root in data['roots']:
        for field in ('history','id','threat'):
            r=deepcopy(root)
            if field=='history':r['history'][0]='0000'
            elif field=='id':r['id']='0'*16
            else:r['threat']='a1a2' if r['threat']!='a1a2' else 'a1a3'
            fail_case(r);n+=1
        for i,br in enumerate(root['recaptures']):
            for field in br:
                r=deepcopy(root)
                r['recaptures'][i][field]='invalid'
                fail_case(r);n+=1
        if 'rescue' in root:
            for rescue in [False,root['recaptures'][0]['move']]:
                r=deepcopy(root)
                if rescue:r['rescue']=rescue
                else:r.pop('rescue')
                fail_case(r);n+=1
    print('Rejected',n,'incorrect or corrupted records')
if __name__=='__main__':
    import sys
    test(sys.argv[1])
