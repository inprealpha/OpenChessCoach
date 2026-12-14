import csv,json,chess as c,statistics as st
rows=list(csv.DictReader(open('middle.csv')));ys=json.load(open("followp.json"))
for x,y in zip(rows,ys):
 b=c.Board(x['fen']);b.push_uci(x['uci']);m=b.parse_san(x['take'])
 x['takep']=round(y[m.uci()],6)
 x['takerank']=list(y).index(m.uci())+1
 if x['safe']=='True':print(x['line'],x['number'],x['offer'],x['take'],x['safe'],x['costly'],x['takep'],x['takerank'])
with open('middle_data.csv','w') as f:
 w=csv.DictWriter(f,list(rows[0]));w.writeheader();w.writerows(rows)
for name,z in [('all',rows),('safe',[r for r in rows if r['safe']=='True']),('gap',[r for r in rows if r['safe']=='True' and r['costly']=='True']),('gap plausible',[r for r in rows if r['safe']=='True' and r['costly']=='True' and r['takep']>=.08])]:
 print(name,len(z),len(set((x['fen'],x['uci']) for x in z)),len(set(x['fen'] for x in z)))
 if name in ('safe','gap'):
    p={(k['fen'],k['uci']):float(k['p']) for k in z}
    print(sum(p.values()),sum(min(2*y,y+.2,.9) for y in p.values()),round(sum(p.values())/153,4),round(sum(min(2*y,y+.2,.9) for y in p.values())/153,4))
