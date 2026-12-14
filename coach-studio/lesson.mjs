// Executable, scripted dialogue. The chess and routing are computed.
// The learner's statements and corrections are fictional inputs.
import {pathToFileURL} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {asSan,fenOf,load,makeUci,moves,play,san} from './core.mjs'
import {challenge} from './fresh.mjs'
import {escapePair,forkPair,game,proofInTwo} from './plans.mjs'

const digest = x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,20)
const startingBoard = game('Nh5 Nd5')
const recaptured = game('Nh5 Nd5 Na6 Bxa6 bxa6')
const afterFork = game('Nh5 Nd5 Na6 Bxa6 bxa6 Nxc7+')
const legal = p=>moves(p).map(m=>san.makeSan(p,m)).sort()
const knownIntent = new Set(['fork','saw-capture','d8','clock','unknown'])

export class Lesson {
  constructor(saved) {
    this.state = saved ? JSON.parse(saved) : {consent:false,events:[],attempts:[]}
    this.events = this.state.events
  }
  permit() {
    if (!this.state.consent) this.state.epoch = randomUUID()
    this.state.consent = true
  }
  forget() {
    this.state={consent:false,events:[],attempts:[]}
    this.events=this.state.events
  }
  save() { return this.state.consent ? JSON.stringify(this.state) : undefined }
  // The exercise has a single synthetic learner and one source game.
  // A real integration also needs account, consent scope and source identity.
  add(event) {
    if (!this.state.consent) return
    if (!event.id || this.events.some(e=>e.id===event.id)) throw Error('Duplicate or missing source')
    if (!knownIntent.has(event.intent) || !['student','coach'].includes(event.by)) throw Error('Bad evidence type')
    const replaces = event.replaces || []
    if (replaces.some(id=>!this.events.some(e=>e.id===id)) || (replaces.length && event.by!=='student'))
      throw Error('Only a learner can correct an existing report')
    this.events.push({id:event.id,by:event.by,intent:event.intent,replaces})
  }
  brief() {
    const inactive = new Set(this.events.flatMap(e=>e.replaces))
    const current = this.events.filter(e=>!inactive.has(e.id) && e.by==='student')
    const reports = new Set(current.map(e=>e.intent))
    return {consent:this.state.consent,source:fenOf(startingBoard),ids:current.map(e=>e.id),
      report:reports.size>1?'conflict':current.at(-1)?.intent||'unknown'}
  }
  prepare() {
    if (!this.state.consent) return {kind:'off'}
    const b = this.brief()
    const token = digest(this.state)
    if (b.report==='unknown' || b.report==='conflict')
      return {token,kind:'ask',prompt:b.report==='conflict' ?
        'I have two accounts of that calculation. Keep one, or leave the reason open?' :
        'What did you expect White to play after your knight went to a6? You can skip this.'}
    if (b.report==='clock') return {token,kind:'brief',prompt:'We can stop here. The game is available for an untimed replay.'}
    if (b.report==='fork') {
      const repair = forkPair()[0]
      if (!repair) return {token,kind:'unavailable'}
      return {token,kind:'move-order',proof:repair,board:fenOf(game('Nh5 Nd5 Na6')),
        prompt:'Your knight does answer the immediate fork. Take White. Would you play the fork straight away?'}
    }
    if (b.report==='saw-capture') {
      const proof=proofInTwo(recaptured)
      if (!proof.length) return {token,kind:'unavailable'}
      return {token,kind:'finish',proof,board:fenOf(recaptured),
        prompt:'You had already seen the bishop. After the pawn takes it back, what would you play as White?'}
    }
    const companion = escapePair()[0]
    if (!companion) return {token,kind:'unavailable'}
    return {token,kind:'escape',proof:companion,board:fenOf(afterFork),
      prompt:'Try your king move on d8. Which square did the checking knight just leave?'}
  }
  show(offer) {
    if (!this.state.consent || offer.token!==digest(this.state)) return undefined
    // Delivery reconstructs proofs locally. Old or edited offers never supply chess facts.
    const current = this.prepare()
    return current.kind===offer.kind ? current.prompt : undefined
  }
  // This measures a prompted reply prediction. Mark hints and repeat exposures.
  attempt({day,id,real,answer,hint=false}) {
    if (!this.state.consent || answer===undefined) return {status:'skipped'}
    const challengeBoard = challenge(id,real)
    const seen = this.state.attempts.some(a=>a.id===id)
    const legalAnswers = challengeBoard.answers
    const judgment = answer==='mate' ? challengeBoard.mate : legalAnswers.includes(answer)
    const row = {day,id,real,answer,correct:judgment,hint,seen,firstIndependent:!hint&&!seen}
    this.state.attempts.push(row)
    return row
  }
}

export function demo() {
  const transcript = ['Illustrative replay. The games are public. All statements and attempts are synthetic.']
  const say = line=>transcript.push(line)
  let tutor = new Lesson()
  tutor.permit()
  tutor.add({id:'g1',by:'coach',intent:'fork'})
  say('Day 1 · At the end of a game as Black')
  say('Coach   '+tutor.show(tutor.prepare()))
  say('Player  I thought they would fork me on c7. My knight can take it.')
  tutor.add({id:'s1',by:'student',intent:'fork'})
  const originalPlan = tutor.prepare()
  if (originalPlan.kind!=='move-order') throw Error('No legal companion')
  say('Coach   '+tutor.show(originalPlan))
  say('Player  Wait, I did see Bxa6. I planned to take the bishop back.')
  tutor.add({id:'s2',by:'student',intent:'saw-capture',replaces:['s1']})
  if (tutor.show(originalPlan)) throw Error('Outdated plan survived')
  const next = tutor.prepare()
  say('Coach   '+tutor.show(next))
  say('Player  Nxc7+ and I thought my king could go to d8. Can we finish next time?')
  tutor.add({id:'s3',by:'student',intent:'d8',replaces:['s2']})
  const prepared=tutor.prepare()
  tutor = new Lesson(tutor.save())
  say('Day 4 · Resuming with permission')
  say('Coach   '+tutor.show(prepared))
  say('Player  d5. That opens the rook. The king has to go to f8.')
  const defense = legal(afterFork)
  if (defense.join()!=='Kf8') throw Error('Not forced')
  const afterDefense = play(afterFork,'e8f8')
  const finish=asSan(afterDefense,['d1d8'])[0]
  say('Coach   Yes. '+defense[0]+' is the only legal reply. Finish it as White.')
  say('Player  '+finish)
  const swapped = asSan(game(''),[prepared.proof.prior])[0]
  say('Coach   I found a version where your king can go to d8. Try the same moves with 7...'+swapped+'.')
  say('Player  Now the knight on d7 blocks the rook. I can move to d8, though I am still in trouble.')
  say('Day 12 · One new board, no hint about the earlier game')
  tutor = new Lesson(tutor.save())
  say('Coach   What would you play for White, and what reply do you expect?')
  say('Player  I’d take on d6 with the knight. Black can play Qxd6.')
  const attempt = tutor.attempt({day:12,id:'108',real:true,answer:'Qxd6'})
  if (!attempt.correct) throw Error('Wrong demonstration')
  say('Coach   Yes. Which change to Black’s last move could turn that check into mate?')
  say('Player  The bishop could have gone to d7. It would get in the queen’s way and take the king’s square.')
  if (!challenge('108',false).mate) throw Error('Missing contrast')
  tutor.attempt({day:12,id:'108',real:false,answer:'mate'})
  say('Day 29 · Another game')
  tutor = new Lesson(tutor.save())
  say('Coach   Imagine the queen taking on f7 here. What happens next?')
  const prediction = tutor.attempt({day:29,id:'173',real:true,answer:'mate'})
  say('Player  That looks like mate.')
  say('Coach   Which piece is meant to protect the queen? Trace its path.')
  const retry = tutor.attempt({day:29,id:'173',real:true,answer:'Kxf7',hint:true})
  if (prediction.correct || !retry.correct) throw Error('Missing recovery')
  say('Player  The pawn on e6 blocks the bishop, so I can take the queen.')
  say('Private record · '+tutor.state.attempts.filter(a=>a.firstIndependent).length+
    ' first predictions on fresh games, one right. A hint helped on one retry. Cause and strategy preference still open.')
  return {transcript:transcript.join('\n'),saved:tutor.save()}
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) console.log(demo().transcript)
