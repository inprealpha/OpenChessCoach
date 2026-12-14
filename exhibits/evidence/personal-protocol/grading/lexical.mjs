// Post hoc topic matcher. Written knowing the worksheet and key, before examining either run.
import {readFileSync,writeFileSync} from 'node:fs'
function topic(s) {
 const t=s.toLowerCase()
 if(!/\b(i|me|my|mine)\b/.test(t))return null
 const capture=/\b(take|takes|took|taking|grab\w*|captur\w*|back)\b/.test(t)
 if(capture&&/\brook\b/.test(t))return 'take'
 if(!/\bking\b/.test(t))return null
 if(capture&&/\b(only|alone|nobody|nothing|else)\b/.test(t))return 'other'
 if(/\b(forced?|must|had to|no other|one choice|only choice)\b/.test(t))return 'exceptKing'
 if(/\b(move|moving|stay|still|keep|off)\b/.test(t))return 'stay'
 return null
}
const sheet=readFileSync(new URL('../blind/worksheet.md',import.meta.url),'utf8')
const rows=[...sheet.matchAll(/^\| (\d\d) \| (.*) \|$/gm)].map(m=>{
 const test=topic(m[2])
 return {id:m[1],call:test?{line:test==='take'?['Bxf7+','Rxf7']:['Bxf7+'],test}:null}
})
writeFileSync(new URL('./lexical.json',import.meta.url),JSON.stringify(rows,null,2)+'\n')
