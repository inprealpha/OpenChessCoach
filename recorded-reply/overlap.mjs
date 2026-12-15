import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const read = file => JSON.parse(readFileSync(resolve(process.argv[2], file+'.json')));
const a = read('cases-10'), b = read('cases-14');
const ten = read('summary-10'), fourteen = read('summary-14');
for (const field of ['panelSHA256','archiveSHA256','before','after']) {
  assert.equal(ten[field], fourteen[field]);
}
assert.equal(a.length,b.length);
assert.equal(a.length,ten.all.positions);
assert.equal(b.length,fourteen.all.positions);

const tests = {
  offGame:r => r.relation === 'switched' || r.relation === 'disappeared',
  switched:r => r.relation === 'switched',
  disappeared:r => r.relation === 'disappeared',
  appeared:r => r.relation === 'appeared',
  changedWitnessSet:r => r.changed,
  opposite:r => r.relation === 'switched' && r.old !== r.fixed
};
function init() {
  return {
    positions:0, sameTopReply:0, sameOffGameCapture:0, sameSwitchedCapture:0, sameOppositeCapture:0,
    ...Object.fromEntries(Object.keys(tests).map(k => [k, {only10:0,both:0,only14:0}]))
  };
}
const output = {all:init(),bothAvailable:init(),fallback:init()};
for (const [i,r] of a.entries()) {
  const other = b[i];
  assert.equal(r.group,other.group);
  assert.equal(r.fixed,other.fixed);
  const same = r.first === other.first;
  if (same) assert.deepEqual(r,other);
  for (const s of [output.all,output[r.group]]) {
    s.positions++;
    if (same) {
      s.sameTopReply++;
      if (tests.offGame(r)) s.sameOffGameCapture++;
      if (tests.switched(r)) s.sameSwitchedCapture++;
      if (tests.opposite(r)) s.sameOppositeCapture++;
    }
    for (const [key, test] of Object.entries(tests)) {
      if (test(r) && test(other)) s[key].both++;
      else if (test(r)) s[key].only10++;
      else if (test(other)) s[key].only14++;
    }
  }
}
for (const [group,counts] of Object.entries(output)) {
  for (const [field,total] of Object.entries({
    offGame:s => s.oldShown-s.oldRecorded, switched:s => s.otherCapture,
    disappeared:s => s.disappeared, appeared:s => s.appeared, opposite:s => s.opposite,
    changedWitnessSet:s => s.changedWitnessSet,
  })) {
    assert.equal(counts[field].both+counts[field].only10, total(ten[group]));
    assert.equal(counts[field].both+counts[field].only14, total(fourteen[group]));
  }
}
console.log(JSON.stringify(output,null,2));
