"""Freeze every eligible card before opening May histories."""
from build_deck import *
def run():
    pool=candidates();accepted=[];declined=[]
    public=json.load(open('public-counts.json')) if Path('public-counts.json').exists() else rates(pool)
    for name in json.load(open('planned.json')):
        try:
            card,evidence=entry(name,pool[name],public[name])
        except ValueError as exc:
            if 'unstable' not in str(exc).lower():raise
            declined.append(name)
        else:accepted.append(name)
    print('accepted',accepted,'declined',declined)
    Path('selection.json').write_text(json.dumps(accepted)+'\n')
if __name__=='__main__':run()
