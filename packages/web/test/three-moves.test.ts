// What is said about three moves to judge, over every one that ships.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import deep from '../../../data-prep/new-positions-deep.json' with { type: 'json' };
import { legalMoves } from '@chess-coach/shared/chess';
import { loosePieces, readLine } from '@chess-coach/shared/coach/explain';
import { negateScore, winningChances } from '@chess-coach/shared/grader';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../../backend/src/new-positions.ts';
import { behind } from '@chess-coach/shared/material-down';
import { amountsSaid, tooMuch, type DeepLines } from '../../../data-prep/amounts-said.ts';
import { costsMoreThanAPawn, losesLater, staysBehind } from '../../../data-prep/behind-later.ts';
import { movesCounted, whatEachLoses, whatItLoses } from '../src/lib/what-it-loses.ts';
import { howItWorks, whatWorks } from '../src/lib/what-works.ts';
import { markedForNothing, whyNothingGoes } from '../src/lib/wrong-try.ts';

const all = (file.positions as unknown as NewPosition[]).filter((p) => p.three);
const list = new NewPositions(all);
const scoreOf = (kept: number | string) => (typeof kept === 'number' ? { cp: kept } : { mate: Number(kept.slice(1)) });
const moves = all.flatMap((p) => list.get(p.position)!.three!);

it('calls no move safe beside a line that shows something taken for good', () => {
  for (const { move, replies } of moves.filter((m) => !losesSomething(m))) {
    expect(staysBehind(move.side, move.fenBefore, move.fenAfter, replies, 5), `${move.fenBefore} ${move.san}`).toBe(false);
  }
});

it('calls no move safe that costs more than a pawn: whoever marks it is right', () => {
  const costly = moves.filter((m) => !losesSomething(m) && costsMoreThanAPawn(m.move.side, m.move.fenBefore, m.move.fenAfter, m.replies));
  expect(costly.map((m) => `${m.move.fenBefore} ${m.move.san}`)).toEqual([]);
});

it('calls no move safe that loses a piece later in its line, or that the Engine likes much less once it is played', () => {
  for (const { position, best, three } of all) {
    const before = scoreOf(best[0]![1]);
    for (const { move, replies } of list.get(position)!.three!.filter((m) => !losesSomething(m))) {
      const { side, fenBefore, fenAfter, uci, san } = move;
      const after = scoreOf(three!.find((m) => m.uci === uci)!.after[1]);
      expect(winningChances(before) - winningChances(negateScore(after)), `${fenBefore} ${san}`).toBeLessThan(0.15);
      expect(losesLater(side, fenBefore, fenAfter, replies, negateScore(after)), `${fenBefore} ${san}`).toBe(false);
    }
  }
});

it('says of every losing move what goes, and never that it only misses a chance', () => {
  for (const m of moves.filter(losesSomething)) {
    expect(whatItLoses(m), `${m.move.fenBefore} ${m.move.san}`).toMatch(/ loses | can take it\.| takes the | which takes | leaves the \w+ on [a-h][1-8] to | down\b| checkmate/);
    expect(whatItLoses(m)).not.toMatch(/ misses /);
  }
});

const said = (fen: string, san: string) => whatItLoses(moves.find((m) => m.move.fenBefore.startsWith(`${fen} `) && m.move.san === san)!);

it('says why taking back is no help where the piece looks guarded', () => {
  expect(said('r1b2rk1/pp2bppp/2n1p3/q2p4/N2pnB2/2P1P2P/PP1NBPP1/R2Q1RK1', 'cxd4')).toBe('White loses a knight for a pawn (12… Nxd2). Taking back gives the queen for a knight (13. Qxd2 Qxd2).');
  // The bishop that checks first is taken too.
  expect(said('r1bq1rk1/ppp2ppp/2nbp3/8/3Pp2N/4P3/PPP1BPPP/R1BQ1RK1', 'd5')).toMatch(/ Taking back gives the queen for a bishop \(10\. Qxd5 Bxh2\+ 11\. Kxh2 Qxd5\)\.$/);
  expect(said('1k1r3r/ppp3pp/4pn2/1N6/1b6/8/Pq1BQPPP/3R1RK1', 'Qxe6')).toBe('White loses a bishop for a pawn (15… Bxd2). Taking back loses the knight on b5 (16. Rxd2 Qxb5).');
  expect(said('rn2kb1r/ppp1q1pp/5p2/3n4/6b1/5N2/PPPPBP1P/RNBQK2R', 'h3')).toMatch(/ The bishop on e2 is pinned, so it can’t take back\.$/);
  expect(said('r4k1r/pbpp1qb1/1pn1pN2/4P3/3P1Q2/2PBR3/PP3PPP/R5K1', 'Bxf6')).toMatch(/ Taking back allows mate in 2\.$/);
  expect(said('rn1qkbnr/p6p/bpp1ppp1/1N1p2B1/3PP3/6Q1/PPP2PPP/R3KBNR', 'Bf4')).toBe('White loses a knight (8… Bxb5). White can take back, but then so can Black (9. Bxb5 cxb5).');
  // The queens go first, one each: the loss comes after them.
  expect(said('r1bqk2r/1pp2ppp/p1n1p3/3P4/1b2R3/2N2N2/PP3PPP/R1BQ2K1', 'O-O')).toMatch(/ Taking back loses the bishop on b4 \(12… bxc6 13\. Qxd8 Rxd8 14\. Rxb4\)\.$/);
  // Black's king is in check twice, so nothing is pinned.
  expect(said('r1bqk2r/pppp4/5n2/2bNppB1/2BnP3/3P4/PPP2PPP/R2QK2R', 'O-O')).not.toMatch(/ pinned/);
});

it('says what is left when both sides have taken, unless it is won back', () => {
  expect(said('r2qkb1r/pbp2pp1/1p3n1p/3p4/2BPP3/7P/PPP2QP1/RNB2RK1', 'e5')).toMatch(/ can take it\. When the captures are over, White has lost a pawn\.$/);
  expect(said('r3r1k1/1pN2p1p/p5p1/5bB1/2Pnn3/3B4/PP4PP/R1K1R3', 'Nf2')).toMatch(/ When the captures are over, Black has lost a rook for a bishop and a pawn\.$/);
  // 15. d4 wins the knight back.
  expect(said('r4rk1/2pq1pp1/p1np3p/1pbBp2n/4P3/P1PP1N1P/1P1B1PP1/R2QK2R', 'Nxe5')).toBe('Nxe5 puts the knight where Black’s knight can take it.');
});

// In parts: all of them take half the time one test may, and on a slow machine all of it.
const PARTS = 4;
it.each(Array.from({ length: PARTS }, (_, i) => i))('names no amount bigger than what two deep searches show, at any of the other people’s positions (part %i)', (part) => {
  const said = (file.positions as unknown as NewPosition[]).filter((_, i) => i % PARTS === part).flatMap(amountsSaid);
  const lines = deep as DeepLines;
  // Not looked at yet: run data-prep/amounts.ts.
  expect(said.filter((s) => !lines[s.key]?.length).map((s) => `${s.key}: ${s.text}`)).toEqual([]);
  expect(said.filter((s) => tooMuch(s, lines[s.key]!)).map((s) => `${s.key}: ${s.text}`)).toEqual([]);
});

it('sees that a piece comes back for the one that went', () => {
  // One that left, 17. Qg5: the bishop goes, and a piece comes back for it.
  const left = { key: '', fen: 'r1b2rk1/ppp3p1/2n2qQB/1N1p4/4p3/8/PPP2PPP/R4RK1 w - - 2 17', uci: 'g6g5', text: 'White loses a bishop for a pawn' };
  const line = ['f6h6 g5h6 g7h6 b5c7 a8b8 c7d5 c8e6 a1d1 b8d8 d5c3 c6d4 c3e4 e6f5 d1e1 d4c2 e1e2 c2d4 e2e3 f5d7 e4c3 d4f5 e3e1 d7c6 e1d1'];
  expect([1, 2].map((by) => tooMuch({ ...left, by }, line))).toEqual([false, true]);
}, 180_000);

it('says what the move cost, not what was missing before it', () => {
  // White has a rook for a knight and two pawns before the move, and gives the rook for a bishop.
  expect(said('5rk1/p1p3pp/3p1q2/n3p3/1pb3B1/8/1PPR1PPP/4QRK1', 'Qe4')).toBe('White loses a rook for a bishop.');
  // Black has no bishop to lose.
  expect(said('r5k1/5p2/7p/6pK/8/p1R1B1R1/r4PP1/8', 'Kg7')).toBe('Black loses a pawn.');
  // 10… Qd4 11. Nc3 Qxe5+: the pawn is back.
  expect(said('rnbqk1r1/ppp1ppbp/7B/4p3/3P4/6Q1/PPP2PPP/RN2K1NR', 'f6')).toBe('White’s pawn takes the pawn on e5, and Black takes back later. Black went from better to worse.');
  for (const m of moves.filter(losesSomething)) expect(whatItLoses(m)).not.toMatch(/ down\b(?! (for|\.))/);
});

it('keeps to a few words, with a real move wherever the Player takes back', () => {
  const losing = moves.filter(losesSomething);
  for (const words of losing.map(whatItLoses)) expect(words.length, words).toBeLessThanOrEqual(241);
  for (const { move, replies, back } of losing.filter((m) => m.back)) {
    const [reply, take] = readLine(move.fenAfter, [replies[0]!, ...back!]);
    expect(take?.capturedAt, `${move.fenBefore} ${move.san}`).toBe(reply!.to);
  }
  expect(losing.filter((m) => m.back).length).toBeGreaterThan(100);
});

it('shows a line up to the last capture that the words count', () => {
  const m = moves.find((x) => x.move.san === 'Bxf6' && x.move.fenBefore.startsWith('r1bq1rk1/pp3pbp/3p1np1/2p3B1/2BQP3/'))!;
  expect(whatItLoses(m)).toMatch(/When the captures are over, White has lost a pawn\.$/);
  // 11. Bxf6 cxd4 12. Bxd8 dxc3 13. Ba5 cxb2.
  expect(movesCounted(whatItLoses(m), m)).toBe(6);
  expect(movesCounted('White loses a pawn.', m)).toBe(0);
});

it('never says that nothing goes after a safe move the Player marked: the pawn they saw may go', () => {
  const said = moves.filter((m) => !losesSomething(m)).map((m) => {
    const { side, fenBefore, fenAfter, san } = m.move;
    const words = markedForNothing(m);
    // Of Black's answers to 9. c3, Nxe4 is the best at depth 22, and it takes a pawn.
    const [last, end] = readLine(fenAfter, m.replies).slice(-2).map((p) => behind(side, p.fenAfter) > behind(side, fenBefore));
    expect(words, `${fenBefore} ${san}`).toBe(last && end ? 'You marked it. It can cost a pawn later, but that is no Mistake.' : 'You marked it, but it is no Mistake.');
    return words;
  });
  expect(said.filter((w) => / cost a pawn/.test(w)).length).toBeGreaterThan(20);
  const c3 = moves.find((m) => m.move.san === 'c3' && m.move.fenBefore.startsWith('r1b1k2r/1pp1qppp/p2b1n2/2p1N3/3PPB2/'))!;
  expect(markedForNothing(c3)).toMatch(/ can cost a pawn/);
});

it('says why nothing goes after a safe move the Player marked, only where the board shows it', () => {
  const safe = moves.filter((m) => !losesSomething(m));
  const said = safe.map((m) => [m, whyNothingGoes(m)] as const);
  // The rest looks free, or costs a pawn, and then nothing is said.
  expect(said.filter(([, words]) => words).length / safe.length).toBeGreaterThan(0.6);
  for (const [{ move }, words] of said.filter(([, w]) => w)) {
    expect(words!.split(' ').length, words).toBeLessThanOrEqual(15);
    const takes = legalMoves(move.fenAfter).flatMap((uci) => readLine(move.fenAfter, [uci])).filter((p) => p.captured);
    expect(!takes.length, `${move.fenBefore} ${move.san}: ${words}`).toBe(/can’t take anything/.test(words!));
    if (!/ trade: /.test(words!)) expect(loosePieces(move.fenAfter).filter((l) => l.piece.side === move.side), `${move.fenBefore} ${move.san}`).toEqual([]);
  }
  const why = (fen: string, san: string) => whyNothingGoes(safe.find((m) => m.move.san === san && m.move.fenBefore.startsWith(`${fen} `))!);
  expect(why('rn1qkb1r/1ppbpppp/p7/1B1p4/8/2P2N2/PPP1QPPP/R1B1K2R', 'Bd3')).toBe('Black can’t take anything after it.');
  expect(why('r1b1k2r/2pq1pp1/1pnbpn1p/1B1pN3/p2P4/P1P1P1B1/1P1N1PPP/R2QK2R', 'Bxe5')).toBe('It’s an even trade: bishop for knight.');
  expect(why('r2q1rk1/ppp2ppp/2npbn2/2b1p1P1/2B1P3/2NPB2P/PPP2P2/R2QK1NR', 'Nd7')).toBe('White’s bishop can take the bishop on c5, but Black can take back.');
  expect(why('r1bq1rk1/1pp2ppp/p1p2n2/4p3/4P3/P2P1N2/1PP2PPP/RN1QK2R', 'O-O')).toBe('Everything Black can take is guarded.');
  // Black's pawn can take the knight, and White's queen the pawn: it holds only for what comes after.
  expect(why('rnbq1bnr/p3k2p/2p2p2/3p2pQ/3Pp2N/2N1P3/PPP2PPP/R1B1K2R', 'Ng6+')).toBeUndefined();
});

it('gives a reason once, however many of the three go wrong for it', () => {
  let shared = 0;
  for (const p of all) {
    const said = whatEachLoses(list.get(p.position)!.three!.filter(losesSomething));
    const first = said.map((words) => words.split(/(?<=[^\d…]\.) (?=[A-Z])/)[0]!);
    const own = first.filter((words) => !words.startsWith('The same thing goes wrong as after '));
    expect(new Set(own).size, p.position).toBe(own.length);
    shared += first.length - own.length;
  }
  expect(shared).toBeGreaterThan(50);
  const three = (fen: string) => whatEachLoses(list.get(all.find((p) => p.position.startsWith(`${fen} `))!.position)!.three!.filter(losesSomething));
  expect(three('1r4k1/1Pn2ppp/p1N5/8/P2r4/6P1/P6P/1R4K1')).toEqual([
    'Rdd8 puts the rook where White’s knight can take it. Black loses a rook.',
    'The rook on b8 was already under attack, and White’s knight can take it. Black loses a rook for a pawn.',
    'The same thing goes wrong as after Rxa4. Black loses a rook.',
  ]);
});

it('has a sound move to show wherever all three are mistakes, and says what it does where the lines show it', () => {
  const lost = all.map((p) => list.get(p.position)!).filter((o) => o.three!.every(losesSomething));
  expect(lost.length).toBeGreaterThan(20);
  const said = lost.flatMap(({ known, three }) => {
    expect(known.grade, `${known.fenBefore} ${known.san}`).toBe('Best');
    expect(three!.map((m) => m.move.uci)).not.toContain(known.uci);
    return three!.map((m) => whatWorks({ move: known, replies: known.replies }, m));
  });
  expect(said.filter(Boolean).length).toBeGreaterThan(said.length / 2);
  const works = (fen: string) => { const o = lost.find((x) => x.known.fenBefore.startsWith(`${fen} `))!; return whatWorks({ move: o.known, replies: o.known.replies }, o.three![0]!); };
  expect(works('2r1kr2/p3b1pp/1p2P3/8/5B2/P7/BPP2PPP/4R1K1')).toBe('Be3 takes the bishop out of reach of Black’s rook.');
  // Nothing the app could say for certain: the move alone.
  expect(works('rnbqk2r/pp3p2/4pn2/3p2B1/8/2PP1Q2/P1P2PPP/R3KB1R')).toBe('');
});

it('where all three are mistakes, says of the best move that it still loses something', () => {
  const says = (fen: string) => { const { known } = list.get(all.find((p) => p.position.startsWith(`${fen} `))!.position)!; return `${known.san} ${howItWorks({ move: known, replies: known.replies })}`; };
  expect(says('2kr3r/ppBq1ppp/2nbpnb1/1N1pN3/3P2P1/2P1P2P/PP3P2/R2QKB1R b')).toBe('Bxe5 is the best move here, but still loses a rook for a knight');
  // A knight goes there too, and White is better for it.
  expect(says('rn2r2k/p5pp/b1p1p3/1p2Ppq1/3P1n2/P1P3B1/B5PP/R1Q1R1K1 b')).toBe('Nh3+ works here');
});
