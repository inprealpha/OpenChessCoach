// Run with Node 24 and a checkout directory. No app or services are started.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
if (!process.argv[2]) throw new Error('Pass the installed Paper checkout directory.');
const load = file => import(pathToFileURL(resolve(process.argv[2], 'packages', file)).href);
const {playLine,playUci,legalMoves,outcomeOfLine,INITIAL_FEN} = await load('shared/src/chess.ts');
const {replyQuestion,compareReply} = await load('shared/src/reply-comparison.ts');
const {nullMoveFen} = await load('shared/src/threat.ts');
const {checkedRepliesFor} = await load('backend/src/reviews.ts');
const {placeQuestion,engineAnswer} = await load('shared/src/coach/engine-tool.ts');
const {candidatesFrom,gradeFromAnalyses} = await load('shared/src/analysis.ts');
const {options,checkedPair,chances,value} = await load('web/src/score/score.ts');
const {winningChancesFor} = await load('shared/src/winning-chances.ts');
const {replyNote} = await load('web/src/score/reply-note.ts');
const {scoreAfterPly} = await load('shared/src/position-score.ts');
const {contrast} = await load('web/src/score/caption.ts');
const {whyFirst} = await load('web/src/score/why-first.ts');
const {trials} = await load('web/src/score/timing.ts');

const line=(cp,...pv)=>({score:{cp},depth:10,pv});
const analysis=(fen,...lines)=>({fen,depth:10,lines});
const attackFen='3r2k1/8/3n4/8/8/4Q3/8/6K1 w - - 1 43';
{
const first=playUci(attackFen,'e3d4');
const second=['d6f5','d6e8'].map(uci=> playUci(first.fenAfter,uci));
console.log('A.',first.san,replyQuestion(first,second),second.map(m=>[m.san,legalMoves(nullMoveFen(m.fenAfter)).filter(u=>u.endsWith('d4'))]));
}
{
const start='r1b1kb1r/2q2ppp/2N1pn2/2pp4/4P3/1RN5/P4PPP/3QKB1R b Kkq - 0 14';
const question={line:['c4']};
const placed=placeQuestion(start,question);
const graded=gradeFromAnalyses(1,'c5c4',analysis(start,line(0,'c5c4','e4d5','c4b3')),undefined);
const answer=engineAnswer(placed,candidatesFrom(analysis(placed.fen,line(0,'e4d5'),line(-1,'f1e2'),line(-8,'c3d5'))),undefined,0);
const checkedReplies=checkedRepliesFor(graded,[{question,answer,ms:0}]);
const choices=options({moves:[graded]},graded,'black');
const pair=checkedPair({checkedReplies,fenBefore:start},choices[0].moves[0],choices);
console.log('B.',answer.candidates.map(c=>[c.san,c.grade]),pair.map(p=>[p.label,p.source]));
const loss=gradeFromAnalyses(1,'e6e5',analysis(start,line(0,'c5c4','e4d5','c4b3'),line(-280,'e6e5')),undefined);
const lossChoices=options({moves:[loss]},loss,'black');
const pairs = checkedRepliesFor(loss,[{question,answer,ms:0}]);
console.log('B2.',loss.grade,'caption',contrast(lossChoices) ?? replyNote(lossChoices,{startFen:start,moves:[]}), 'second reply',checkedPair({checkedReplies:pairs,fenBefore:start},lossChoices[0].moves[0],lossChoices)[1].label);
}
{
const game=playLine(INITIAL_FEN,['f2f3','e7e5','g2g4']);
const fen=game.at(-1).fenAfter;
const m=gradeFromAnalyses(1,'d8h4',analysis(fen,{score:{mate:1},depth:10,pv:['d8h4']}),undefined);
const after=scoreAfterPly([m],1);
console.log('C.',m.san, 'played score', value(chances({moves:[m]},1,'black')), 'candidate',value(options({moves:[m]},m,'black')[0].chances),'raw playedScore',value(winningChancesFor(m.playedScore,m.side,'black')),'scoreAfterPly',value(winningChancesFor(after.score,after.pov,'black')));
}
{
globalThis.$state=(x)=>x;
const {Line}=await load('web/src/lib/game.svelte.ts');
const l=new Line('r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18',['d1e2','d7d6','e2c4','g8h8']);
const before=l.sansUntilCursor();
l.goTo(2);l.goTo(1);l.play('c6d4');
console.log('D.',before,'->',l.sansUntilCursor(), 'atEnd', l.atEnd);
}
{
const start='r2qkbnr/1b1p2pp/p1p1p3/4p3/2B2B2/2N5/PPP2PPP/R2QK2R w KQkq - 97 70';
const a=gradeFromAnalyses(1,'f4g5',analysis(start,line(300,'d1h5'),line(0,'f4g5')),undefined);
const b=gradeFromAnalyses(2,'g8f6',analysis(a.fenAfter,line(0,'g8f6')),undefined);
const p=whyFirst([a,b],1);
console.log('E.',a.grade,p?.kind,p?.support,p?.wait.map(m=>m.san),p?.later.map(m=>m.san));
if(p) {const t=trials(p,[])[1]; console.log('E2.', t.question, 'Outcome:',outcomeOfLine(start,t.path),'suggested',t.answer?.san);}
}
const {playSan} = await load('shared/src/chess.ts');
{
const fen='7k/8/8/3b4/8/8/2N1N3/3K4 b - - 0 1';
const [reply,choice]=playLine(fen,['d5f3','c2d4']);
const second=playUci(fen,'d5b3');
const same=playSan(second.fenAfter,choice.san);
console.log('F.',reply.san,choice.san,choice.uci, compareReply(fen,[],reply,choice,second.uci),same.san,same.uci);
}
const {trade} = await load('web/src/score/timing.ts');
{
const fen='r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
const m=gradeFromAnalyses(21,'c4f7',analysis(fen,line(20,'a3b4','e4f3','d1f3'),line(-180,'c4f7','f8f7')),undefined);
const r=gradeFromAnalyses(22,'g8f7',analysis(m.fenAfter,line(180,'f8f7','a3b4','e4f3','a1a3'),line(-30,'g8f7','f3g5')),undefined);
const p=whyFirst([m,r],21);
console.log('G.',m.grade, 'Game',m.san,r.san,'Reply played?',p.replyPlayed,'caption',trade(p)?.played);
}
{
const history=playLine(INITIAL_FEN,['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6']);
const m=gradeFromAnalyses(7,'f3g1',analysis(history.at(-1).fenAfter,line(0,'f3g1','f6g8','e2e4','e7e5')),undefined,{startFen:INITIAL_FEN,moves:history});
const o=options({moves:[...history,m]},m,'white')[0];
console.log('H.',o.moves.map(m=>m.san),'after 2',outcomeOfLine(INITIAL_FEN,[...history,...o.moves.slice(0,2)]));
}

{
 const fen=INITIAL_FEN;
 const g=gradeFromAnalyses(1,'e2e4',analysis(fen,line(100,'e2e4'),line(0,'d2d4')),undefined);
 console.log('I. White moves, Black player',options({moves:[g]},g,'black').map(o=>[o.moves[0].san,o.chances.text,o.chances.evaluation]));
}
{
const fen='4k3/8/8/8/4b3/8/P1N5/3K4 b - - 0 1';
const [reply,choice]=playLine(fen,['e4f5','c2d4']);
const second=playUci(fen,'e4c2');
console.log('J.',reply.san,choice.san,second.san, compareReply(fen,[],reply,choice,second.uci));
}
