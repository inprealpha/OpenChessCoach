import json
subset={}
for i,l in enumerate(open('p.out')):
 x=json.loads(l)
 if len(x['ww'])==1:subset[str(i)]=x
assert subset==json.load(open('contrasts.json'))
print(i+1,'pairs,',len(subset),'with a unique winning trade')
