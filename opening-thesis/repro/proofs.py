"""A manual shortlist of exact sibling contrasts for higher-budget verification.
Move order is common stem / familiar reply / contrasting reply / habitual move / expected punishment / candidate adjustment.
All UCI is parsed from legal SAN on the specific position."""
from challenge import *
STUDIES="""
jump|e4 e5 Nf3 Nc6 Bc4|Nf6|Bc5|Ng5|Qxg5|O-O
italian-centre|e4 e5 Nf3 Nc6 Bc4|Bc5|Nf6|c3|Nxe4|d3
italian-black|e4 e5 Nf3 Nc6|Bc4|c3|Bc5|d4|d5
french-bishop|e4|e5|e6|Bc4|d5|d4
caro-bishop|e4|e5|c6|Bc4|d5|d4
sicilian-knight|e4 c5|Nf3|d4|Nc6|d5|cxd4
e4-knight|e4|e5|d5|Nf3|dxe4|exd5
ale-k|e4|e5|Nf6|Nf3|Nxe4|e5
ale-b|e4|e5|Nf6|Bc4|Nxe4|e5
french-push|e4 e6 d4|d5|d6|e5|dxe5|Nf3
petrov|e4 e5 Nf3|Nc6|Nf6|Bc4|Nxe4|Nc3
philidor|e4 e5 Nf3|Nf6|d6|Nxe5|dxe5|d4
italian-scotch|e4 e5 Nf3 Nc6|Bc4|d4|Bc5|dxc5|exd4
sicilian-black|e4 c5|Nf3|d4|d6|dxc5|cxd4
centre-black|e4 e5|Nf3|d4|Nf6|dxe5|exd4
centre-bishop|e4 e5|Bc4|Nf3|Bc5|Nxe5|Nc6
queens-bishop|d4 d5|c4|Bg5|e6|Bxd8|c5
budapest|d4 Nf6 c4|e6|e5|Nc3|exd4|dxe5
petrov-black|e4 e5 Nf3 Nf6|Bc4|Nc3|Nxe4|Nxe4|Nc6
central-italian|e4 e5 Nf3 Nc6 Bc4 Nf6|Ng5|Nc3|d5|exd5|Nxe4
italian-f7|e4 e5 Nf3 Nc6 Bc4 Nf6|d3|Ng5|d6|Nxf7|d5
french|e4 e6 d4 d5|e5|Nc3|c5|exd5|Nf6
black-fianchetto|e4 c5 Nf3 g6 d4 cxd4|Nxd4|Qxd4|Bg7|Qxg7|Nf6
sicilian-e5|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4|Nf6|e5|Nc3|exd4|Nb5
lopez|e4 e5 Nf3 Nc6 Bb5 a6 Bxc6|bxc6|dxc6|Nxe5|Qd4|O-O
black-scotch|e4 e5 Nf3 Nc6 d4 exd4 Bc4|Bc5|Nf6|c3|Nxe4|e5
caro-queen|e4 c6 Nf3 d5 e5 Bf5 d4 e6|c3|Bd3|c5|Bxf5|Bxd3
caro-third|e4 c6 d4 d5 e5 Bf5|Nf3|Bd3|e6|Bxf5|Bxd3
black-philidor|e4 e5 Nf3 d6|Bc4|d4|Be7|dxe5|exd4
sicilian-advance|e4 c5 Nf3 Nc6|Bc4|d4|e6|d5|cxd4
black-queen|d4 d5 c4 dxc4|e3|Nc3|b5|Nxb5|a6
centre-french|e4 e6 Nf3|d6|d5|d4|dxe4|e5
""".strip()
def proposals():
    out={}
    for spec in STUDIES.splitlines():
        name,stem,g,x,m,p,a=spec.strip().split('|')
        if g==x:continue
        stem=tuple(stem.split());good=stem+(g,);bad=stem+(x,)
        mm=uci(good,m)
        if mm!=uci(bad,m):raise ValueError(spec)
        pp=uci(bad+(m,),p)
        aa=uci(bad,a)
        out[name]=dict(stem=stem,g=g,x=x,m=m,p=p,a=a,mm=mm,pp=pp,aa=aa,good=good,bad=bad)
    return out
def details(item,nodes,eng=None,root=False):
    e=eng.analyse if eng else look
    good=board(item['good']);bad=board(item['bad']);m=item['mm'];p=item['pp'];alt=item['aa']
    b=board(item['stem'])
    s=e(good,nodes);t=e(bad,nodes);s_m=e(after(good,m),nodes);t_m=e(after(bad,m),nodes)
    if not all([s,t,s_m,t_m]):return None
    t_alt=e(after(bad,alt),nodes) if t[1][0]!=alt else None
    t_reply=e(after(after(bad,m),p),nodes) if t_m[1][0]!=p else None
    parent=e(b,nodes) if root else None
    return dict(n=nodes,good=s,bad=t,g_m=s_m,x_m=t_m,swing=t[0]+t_m[0],cost=s[0]+s_m[0],alt_cost=(t[0]+t_alt[0]) if t_alt else 0,
                reply_cost=(t_m[0]+t_reply[0]) if t_reply else 0,a_top=t[1][0]==alt,p_top=t_m[1][0]==p,alt=t_alt,reply=t_reply,parent=parent)
def line(name,item,d):
    short=[d['cost'],d['swing'],d['alt_cost'],d['reply_cost']]
    if d['parent']:short += [d['parent'][0]+d['good'][0],d['parent'][0]+d['bad'][0]]
    print(name,d['n'],*short,'|',d['good'][0],-d['g_m'][0],d['bad'][0],-d['x_m'][0],'|',d['bad'][1][0],d['x_m'][1][0],flush=True)
def high():
    all_items=proposals()
    chosen=set(os.getenv('PROVE','').split())
    with Engine() as eng:
        for n in map(int,sys.argv[1:]):
            for name,item in all_items.items():
                if chosen and name not in chosen:continue
                d=details(item,n,eng,root=True)
                line(name,item,d)
if __name__=='__main__':
    if len(sys.argv)>1: high()
    else:
        for name,item in proposals().items():
            d=details(item,40000)
            if d:line(name,item,d)
            else:print(name,'missing')
