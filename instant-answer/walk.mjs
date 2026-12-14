// Replay every submission reachable in a built-in exercise. A repair is
// requested only after a proof passes. The ordinary grader selects all roots.
export const examples = ['castle', 'guard', 'bishop', 'knight'];
export async function walk(api, createSession, record, defaultsOnly = false) {
  const { legalMoves, counterplayExample, counterplayLine, checkCounterplay, checkRepair, checkedCounterplayFeedback } = api;
  const cards = {};
  for (const name of examples) {
    const card = counterplayExample(name);
    const counts = {
      openings:0, proofs:0, acceptedProofs:0, uncertainProofs:0, openingsWithProof:0,
      repairs:0, acceptedRepairs:0, uncertainRepairs:0, comparisons:0, captions:0,
    };
    for (const q of defaultsOnly ? [card.stop] : legalMoves(card.fen)) {
      const line = counterplayLine(card, q);
      if (!line) continue;
      counts.openings++;
      const session = createSession(name, card);
      const replies = [];
      for (const r of defaultsOnly ? [card.reply] : legalMoves(line.plan.fenAfter)) {
        const proof = await checkCounterplay(card, q, r, session);
        record(name,q,r,proof);
        counts.proofs++;
        if (proof.status === 'accepted') replies.push(r);
        if (proof.status === 'uncertain') counts.uncertainProofs++;
      }
      if (!replies.length) continue;
      counts.openingsWithProof++;
      counts.acceptedProofs += replies.length;
      const repairs = [];
      for (const y of defaultsOnly ? [card.repair] : legalMoves(line.opponent.fenAfter)) {
        const repair = await checkRepair(card, q, y, session);
        record(name,q,'repair',y,repair);
        counts.repairs++;
        if (repair.status === 'uncertain') counts.uncertainRepairs++;
        if (repair.status !== 'accepted') continue;
        repairs.push(y);
      }
      counts.acceptedRepairs += repairs.length;
      for (const r of replies) {
        for (const y of repairs) {
          const feedback = await checkedCounterplayFeedback(card, q, r, y, session);
          record(name,q,r,y,feedback);
          counts.comparisons++;
          if (feedback) counts.captions++;
        }
      }
    }
    cards[name] = counts;
  }
  return cards;
}
