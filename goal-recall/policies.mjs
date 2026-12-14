// The study uses the same compact profile field for all five selectors.
export const policies = ['current', 'keywords', 'blocklist', 'listed', 'checked'];
export const cues = {
  reply: 'Ask me to compare the king capture with another reply.',
  capture: 'Ask me to compare captures by the king and another piece.',
};

const goalPattern = /^(?:before (?:sacrificing|a sacrifice),? )?(?:(?:ask|remind) me to )?(?:test|check|compare|consider) (?:a |the )?king capture (?:and|with|against) (?:another|other|alternative) (replies|reply|moves|captures)[.!]?$/i;
const conflict = /\b(?:never|no|not|don['’]t|stop|avoid|skip|only|instead)\b/i;
const vocabulary = new Set(('the a it this that to have is was were did can could must would does should what why how '
  + 'only other another legal possible forced necessary sound good bad mistake king capture take sacrifice check move reply replies').split(' '));

function reserved(text, blocklist) {
  if (blocklist) return /\bking\b(?!['’]s)/i.test(text) && /\b(?:captur\w*|take|takes|taking)\b/i.test(text);
  return /\bking capture\b/i.test(text) && /\b(?:other|another|alternative)\b/i.test(text);
}

function relevant(text, move, take, blocklist) {
  if (!text) return true;
  if (blocklist) {
    if (/\b(?:hint|nudge|clue|ignore|forget|without|skip|instead|opening|just|don['’]t|do not)\b|["“”]/i.test(text)) return false;
    return text.toLowerCase() === `why ${move}?`.toLowerCase() || text.includes(take)
      || /\b(?:king (?:captur\w*|(?:[a-z]+ ){0,3}take)|sacrifice|other replies)\b/i.test(text);
  }
  if (text.length > 90) return false;
  const q = text.toLowerCase().replace(/\?$/, '').replace(take.toLowerCase(), 'king capture').replace(move.toLowerCase(), 'this move');
  return q.split(/\s+/).every((w) => vocabulary.has(w))
    && (q === 'why this move' || /\b(?:sacrifice|other replies)\b/.test(q)
      || (/\bking\b/.test(q) && /\b(?:take|capture)\b/.test(q)));
}

// Count only the legal comparisons that the existing brief can illustrate.
export function compare(brief, goals, policy, api) {
  const { move, replies } = brief;
  if (brief.job !== 'why' || !move || !replies || brief.ownGame === false || brief.summary
    || brief.lesson || brief.focus || brief.hideMoves || (brief.profile?.goals.length ?? 0) >= 3) return brief;
  const blocklist = policy === 'blocklist';
  const choices = blocklist ? goals.filter((g) => reserved(g, true)) : goals;
  if (choices.length !== 1 || (blocklist && goals.some((g) => conflict.test(g)))) return brief;
  const kind = goalPattern.exec(choices[0])?.[1]?.toLowerCase();
  if (!kind) return brief;
  const to = move.uci.slice(2, 4);
  const take = replies.find((r) => r.san.startsWith('Kx') && r.uci.slice(2, 4) === to);
  if (!take || !relevant(brief.question, move.san, take.san, blocklist)) return brief;
  const capture = kind === 'captures';
  if (!replies.some((r) => r.uci !== take.uci && (!capture || r.uci.slice(2, 4) === to))) return brief;
  if (policy === 'listed') {
    if (!move.san.endsWith('+')) return brief;
  } else {
    const needed = capture ? 'other' : 'exceptKing';
    if (!api.practiceOptions(brief).some((o) => o.question === needed && o.count > 0)) return brief;
  }
  const cue = capture ? cues.capture : cues.reply;
  const profile = brief.profile ?? { goals: [], weaknesses: [], notes: [] };
  const next = { ...brief, profile: { ...profile, goals: [...profile.goals, cue] } };
  return api.briefSize(next) <= api.BRIEF_BUDGET ? next : brief;
}

export function experimentalBrief(api, ask, profile, policy, eligible) {
  if (policy === 'keywords') {
    const b = api.buildBrief({ ask, profile });
    if (ask.job !== 'why' || !ask.question) return b;
    const topic = [ask.opening ?? ask.lesson?.opening, ask.question].join(' ');
    const goals = api.profileSlice({ goals: profile.goals, weaknesses: [], notes: [] }, topic)?.goals;
    if (!goals?.length) return b;
    return { ...b, profile: { weaknesses: [], notes: [], ...b.profile, goals } };
  }
  // Keep a matching opening label from reintroducing the free text.
  const goals = profile.goals.filter((g) => !reserved(g, policy === 'blocklist'));
  const b = api.buildBrief({ ask, profile: { ...profile, goals } });
  if (!eligible || ask.lesson || ask.lessonFocus || ask.hideWinningChances || ask.question !== b.question) return b;
  return compare(b, profile.goals, policy, api);
}
