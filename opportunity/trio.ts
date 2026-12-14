import { isValidFen, legalMoves, outcomeOf, playUci, type PlayedMove } from '@chess-coach/shared/chess';

type Check = { uci: string; san: string; escapes: { uci: string; san: string }[] };
type Branch = { setup: PlayedMove; checks: [Check, Check]; mate: string | null };
type Trial = { setup: PlayedMove; checks: Map<string, PlayedMove>; mates: string[] };
export type Trio =
  | { status: 'found'; work: number; branches: [Branch, Branch, Branch] }
  | { status: 'none' | 'capped' | 'invalid'; work: number };

/**
 * Fresh, standard-chess FEN. Each rules call and each candidate tuple costs a unit.
 * A bounded search can miss a trio. It never scores an incomplete reply list.
 * Order is solution-bearing. Shuffle branches and hide SAN suffixes during a quiz.
 */
export function findTrio(fen: string, budget = 1500): Trio {
  const cap = Number.isFinite(budget) ? Math.min(1500, Math.max(0, Math.floor(budget))) : 0;
  let work = 0;
  const limit = {};
  function debit() { if (work >= cap) throw limit; ++work; }
  function moves(f: string) { debit(); return legalMoves(f); }
  function play(f: string, m: string) {
    debit();
    const p = playUci(f, m);
    if (!p) throw new Error('Inconsistent legal move list');
    return p;
  }
  function detail(p: PlayedMove): Check {
    const escapes = moves(p.fenAfter).map(u => {
      const { uci, san } = play(p.fenAfter, u);
      return { uci, san };
    });
    return { uci: p.uci, san: p.san, escapes };
  }
  try {
    debit();
    if (fen.length > 128 || !isValidFen(fen)) return { status: 'invalid', work };
    debit();
    if (outcomeOf(fen) || Number(fen.split(' ')[4]) >= 98) return { status: 'none', work };
    const groups = new Map<string, string[]>();
    for (const m of moves(fen).sort().reverse()) {
      if (m.length !== 4) continue;
      const from = m.slice(0, 2);
      if (!groups.has(from)) groups.set(from, []);
      groups.get(from)!.push(m);
    }
    for (const group of groups.values()) {
      if (group.length < 3) continue;
      const rows: Trial[] = [];
      for (const m of group) {
        const setup = play(fen, m);
        if (/[x+#O]/.test(setup.san)) continue;
        const checks = new Map<string, PlayedMove>(), mates: string[] = [];
        for (const r of moves(setup.fenAfter)) {
          const reply = play(setup.fenAfter, r);
          if (/[+#]$/.test(reply.san)) checks.set(r, reply);
          if (reply.san.endsWith('#')) mates.push(r);
        }
        if (mates.length <= 1 && checks.size >= 2) rows.push({ setup, checks, mates });
      }
      const wins = rows.filter(t => t.mates.length === 1);
      const blanks = rows.filter(t => !t.mates.length);
      for (const [i, a] of wins.entries()) for (const b of wins.slice(i + 1)) {
        debit();
        const x = a.mates[0]!, y = b.mates[0]!;
        if (x === y || !a.checks.has(y) || !b.checks.has(x)) continue;
        for (const c of blanks) {
          debit();
          if (!c.checks.has(x) || !c.checks.has(y)) continue;
          const branch = (t: Trial): Branch => ({
            setup: t.setup, mate: t.mates[0] ?? null,
            checks: [detail(t.checks.get(x)!), detail(t.checks.get(y)!)],
          });
          const branches: [Branch, Branch, Branch] = [branch(a), branch(b), branch(c)];
          return { status: 'found', branches, work };
        }
      }
    }
    return { status: 'none', work };
  } catch (err) {
    if (err === limit) return { status: 'capped', work };
    throw err;
  }
}
