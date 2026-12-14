"""Human-readable audit index with legal notation for every published card."""
import json
from pathlib import Path
import chess
from audit import advance,describe

def sequence(b,line):
    return b.variation_san([chess.Move.from_uci(m) for m in line])

def show(out):
    cards=json.loads((out/'deck.json').read_text())['cards']
    coverage=json.loads((out/'coverage.json').read_text())
    may=coverage['reports']['may-15'];selection=coverage['selected']
    assert len(cards)==len(selection) and len(set(selection))==len(selection)
    pairs=[];single=[];metadata=[]
    for source,card in zip(selection,cards,strict=True):
        key=card['key'];prefix=card['prefix'];stem=advance(chess.Board(),prefix)
        initial=sequence(chess.Board(),prefix)
        branches=card['directions'];d=branches[0]
        first=sequence(stem,[d['usualReply'],d['habit']])
        second=sequence(stem,[d['changedReply'],d['adjustment']])
        def counter(t):
            pos=advance(stem,[t['changedReply']])
            return sequence(pos,[t['habit'],t['counter']])
        if len(branches)==2:
            common=card.get('sharedAlternative')
            if common:
                a,b=[describe(advance(stem,[q['changedReply']]),[common])[0] for q in branches]
                assert a==b
            pairs.append([key,initial,first,second,counter(d),counter(branches[1]),a if common else '—'])
        else:
            changed=sequence(stem,[d['changedReply'],d['habit'],d['counter']])
            single.append([key,initial,first,changed,second])
        metadata.append([key,source,card['side'].capitalize(),card['turn'],may['eligibleByItem'].get(source,0),may['selectedByItem'].get(source,0)])
    def table(head,entries):
        return '\n'.join(['| '+' | '.join(map(str,row))+' |' for row in [head,['---']*len(head)]+entries])
    text=['# Index of verified contrasts',
      'This index is for checking individual examples. A learner should see one relevant decision. In each row, start from the common moves and compare the opponent’s two replies. The listed continuations are legal and checked. A counter is one possible response. An offered pawn can be deliberate.',
      '## Reciprocal choices',
      'In the first row, c3 after ...Bc5 and Ng5 after ...Nf6 both work. Swapping them allows the immediate replies shown in the next two columns. The last column gives a verified common plan where available. A dash gives no verdict on other moves.',
      table(['Card','Common moves','Line A','Line B','A’s move after B','B’s move after A','Shared move'],pairs),
      '## One-way choices',
      'The familiar move is viable against the original reply. The opponent’s changed reply makes a specific counter available. The adjustment is one checked response to the changed reply.',
      table(['Card','Common moves','Familiar line','Changed line with counter','Possible adjustment'],single),
      '## Sources and coverage',
      'Source labels match the historical study data. Numeric pairs map to the reciprocal-pair screen. Matched histories can overlap across cards. The final column counts the one direct or optional choice selected per eligible May history with 15 earlier games. No personal identifiers are present.',
      table(['Card','Study label','Learner','Turn','Matched','Selected'],metadata)]
    assert sum(row[-1] for row in metadata)==may['results']['optional-either']['n']
    (out/'cards.md').write_text('\n\n'.join(text)+'\n')
if __name__=='__main__':show(Path('release'))
