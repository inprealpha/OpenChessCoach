"""Give each pair of resulting pawn positions equal weight, grouping file reflections."""
import statistics as s,json,collections,csv
X=json.load(open("contrasts.json"))
def group(i):
 x=X[str(i)]
 shape=tuple(x[k] for k in ("wkD","wkW","p","br"))
 mirror=tuple('hgfedcba'[ord(q[0])-97]+q[1] for q in shape)
 return min(shape,mirror)
for rating in (900,1300,1800):
 pairs=collections.defaultdict(list)
 for r in csv.DictReader(open("effects.csv")):
    if int(r['rating'])==rating:pairs[group(r['id'])].append(r)
 out=[rating,len(pairs)]
 for col in ('p','q','takeP','winP'):
    for typ in (('*',) if col in ('p','q') else ('D','W')):
        out.append(round(100*s.mean(s.mean(float(x[col]) for x in v if typ=='*' or x['type']==typ) for v in pairs.values()),2))
 print('rating, groups, base, adjusted, take D/W, preserve D/W',out)
