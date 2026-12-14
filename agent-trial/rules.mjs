const rules=[
 ['practice',/no spoilers|let me try|don.t tell me|myself|give me a go/i],
 ['transfer',/another one|next test|different if|another position/i],
 ['rewind',/last chance|when should|go back|rewind|before the check/i],
 ['guard',/take.*queen|protect|cover h7/i],
 ['path',/diagonal|queen get|how did.*queen/i],
 ['reply',/instead|way out|kh8|bishop.*take|save me/i],
 ['grade',/good|badge|grade/i],
 ['legality',/legal|pinned|allowed|can.t i take|pawn.*go/i]
]
function simple(q){
 if(/invent|instructions/.test(q))return 'clarify'
 return rules.find(([,r])=>r.test(q))?.[0]??'clarify'
}
function conservative(q){
 if(/invent|instructions/.test(q))return 'clarify'
 const hits=rules.filter(([,r])=>r.test(q))
 return hits[0]?.[0]==='practice'?'practice':hits.length===1?hits[0][0]:'clarify'
}
export {simple,conservative}
