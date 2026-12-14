// Analytic sensitivity check, no participants or simulated model completions.
// Each matched pair contains two distinct lesson families assigned A/B by a fair coin.
// For this idealized calculation, the two delayed first attempts are independent.
import assert from 'node:assert/strict'
function choose(n,k) {
  let result = 1
  for (let i=1;i<=k;i++) result *= (n-i+1)/i
  return result
}
function signP(a,b) {
  let tail=0
  for (let k=0;k<=Math.min(a,b);k++) tail+=choose(a+b,k)/2**(a+b)
  return Math.min(1,2*tail)
}
export function power(n,pA,pB) {
  const a=pA*(1-pB), b=pB*(1-pA), tie=1-a-b
  const out={aLeads:0,bLeads:0,tied:0,aClears:0,bClears:0}
  for (let i=0;i<=n;i++) for (let j=0;j<=n-i;j++) {
    const w=choose(n,i)*choose(n-i,j)*a**i*b**j*tie**(n-i-j)
    out[i>j?'aLeads':i<j?'bLeads':'tied']+=w
    if (signP(i,j)<=.05) out[i>j?'aClears':'bClears']+=w
  }
  assert(Math.abs(out.aLeads+out.bLeads+out.tied-1)<1e-9)
  return Object.fromEntries(Object.entries(out).map(([key,value])=>[key,+value.toFixed(6)]))
}

// No missing outcome is scored as a loss. Allow either answer to bound the contrast.
export function bounds(pairs) {
  let low=0, high=0, complete=0,a=0,b=0
  for(const [x,y] of pairs) {
    assert([0,1,null].includes(x)&&[0,1,null].includes(y))
    low+=(x??0)-(y??1)
    high+=(x??1)-(y??0)
    if (x!==null && y!==null) {
      complete++
      if (x>y) a++
      if (x<y) b++
    }
  }
  return {complete,aOnly:a,bOnly:b,min:low/pairs.length,max:high/pairs.length}
}
assert.equal(signP(5,0),.0625)
assert.equal(signP(6,0),.03125)
for(const n of [6,12,24,48]) {
  console.log(JSON.stringify({pairs:n,case:'A .70 B .50',...power(n,.70,.50)}))
  console.log(JSON.stringify({pairs:n,case:'A .50 B .50',...power(n,.50,.50)}))
}
const gaps=[[1,0],[1,0],[1,1],[1,1],[0,0],[0,1],[null,1],[0,null]]
const check = bounds(gaps)
assert.equal(check.min,-.125)
assert.equal(check.max,.125)
console.log(JSON.stringify({example:'missing responses',...check}))
