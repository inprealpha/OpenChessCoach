import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Socket, Server } from 'node:net';
import { Socket as Datagram } from 'node:dgram';
import { load, revision } from './checkout.mjs';
import { goal, captures, probes } from './probes.mjs';
import { compare, cues, experimentalBrief, policies } from './policies.mjs';

// Fail on accidental network use. Stockfish reads its WebAssembly locally.
let attempts = 0;
function offline() {
  attempts++;
  throw Error('Replay attempted network access');
}
globalThis.fetch = offline;
Socket.prototype.connect = offline;
Server.prototype.listen = offline;
Datagram.prototype.send = offline;
Datagram.prototype.bind = offline;

const api = await load();
const rows = probes(api);
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const migration of api.MIGRATIONS) db.exec(migration);
const clock = new api.FakeClock();
const engine = new api.EngineService(() => api.createNodeEngine(1), { depth: 10, multiPv: 5 });
const note = 'Synthetic note about the king capture and other replies.';
api.addCoachNote(db, clock, note);

class Recorder extends api.FakeCoach {
  async ask(call, onText) {
    this.last = call;
    return super.ask(call, onText);
  }
}
const fake = new Recorder({ chunkDelayMs: 0 });

// Only the research subclass substitutes a selector. The baseline calls the
// application method unchanged. The fake, guard and in-memory call log are shared.
class StudyCoach extends api.CoachService {
  brief(ask) {
    if (this.policy === 'current') return super.brief(ask);
    return experimentalBrief(api, ask, api.getProfile(db), this.policy, this.eligible);
  }
}
const coach = new StudyCoach(db, clock, fake);
const latest = db.prepare('SELECT brief FROM coach_calls ORDER BY id DESC LIMIT 1');

async function run(row, facts, policy) {
  const { scope, request } = row;
  const review = scope === 'current' || scope === 'sample';
  const board = !scope && request.job === 'why' && !request.playerSide && !request.opening && request.chancesSide === 'white';
  coach.policy = policy;
  coach.eligible = board || review;
  const answer = await coach.ask(structuredClone(facts), () => {}, {
    engine, ...(review && { canPractise: () => true }),
  });
  const brief = JSON.parse(latest.get().brief);
  assert.deepEqual(brief, fake.last.brief);
  const { profile, ...chess } = brief;
  const practice = fake.last.practice ?? [];
  const prompt = api.userPrompt(brief, practice);
  const chars = api.briefSize(brief);
  const goals = profile?.goals ?? [];
  assert.ok(chars <= api.BRIEF_BUDGET);
  assert.ok(goals.every((g) => prompt.includes(g)));
  const fixed = Object.values(cues);
  if (['checked', 'listed', 'blocklist'].includes(policy)) {
    assert.ok(goals.length <= 1 && goals.every((g) => fixed.includes(g)));
  }
  // A match on an unrelated saved Goal must never score as a useful hit.
  if (row.want && goals.length) {
    const target = row.want === 'capture' ? captures : row.goals.find((g) => /king/i.test(g));
    assert.ok(goals.length === 1 && [target, cues[row.want]].includes(goals[0]), row.name);
  }
  const outcome = row.want ? (goals.length ? 'helpful' : 'missed') : (goals.length ? 'unwanted' : 'quiet');
  return {
    brief, chars, outcome, promptChars: prompt.length,
    invariant: { chess, answer, practice, notes: profile?.notes ?? [], weaknesses: profile?.weaknesses ?? [] },
  };
}

function verifyEvidence(brief, name) {
  const options = Object.fromEntries(api.practiceOptions(brief).map((o) => [o.question, o.count]));
  if (name === 'typed') {
    assert.deepEqual(brief.replies.map((m) => m.san).sort(), ['Ke7', 'Kxf7']);
    assert.equal(options.other, 0);
    assert.equal(options.exceptKing, 1);
    const enriched = compare(brief, [goal], 'checked', api);
    const cost = api.briefSize(enriched) - api.briefSize(brief);
    assert.equal(cost, 106);
    // A one-character overflow must drop the cue, preserving every existing fact.
    const pad = api.BRIEF_BUDGET - api.briefSize(enriched);
    const exact = { ...brief, recentMoves: brief.recentMoves + 'x'.repeat(pad) };
    assert.equal(api.briefSize(compare(exact, [goal], 'checked', api)), api.BRIEF_BUDGET);
    const over = { ...exact, recentMoves: exact.recentMoves + 'x' };
    assert.equal(compare(over, [goal], 'checked', api), over);
    const followUp = { ...brief, summary: 'Prior exchange' };
    assert.equal(compare(followUp, [goal], 'checked', api), followUp);
  }
  if (name === 'discovered-check') {
    assert.ok(brief.replies.some((r) => r.san === 'Kxf7'));
    assert.equal(options.exceptKing, undefined);
  }
  if (name === 'pinned-capture') assert.equal(options.other, 0);
  if (name === 'two-captures') assert.equal(options.other, 1);
  if (name === 'unlisted-other-capture') {
    assert.ok(options.other > 0);
    assert.ok(!brief.replies.some((r) => r.san === 'Nxe7'));
  }
}

async function replay() {
  assert.equal(rows.length, 90);
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length);
  assert.equal(rows.filter((r) => r.want).length, 25);
  const summary = {
    revision, probes: rows.length, distinctBoards: new Set(rows.map((r) => r.request.fen)).size,
    positive: rows.filter((r) => r.want).length, negative: rows.filter((r) => !r.want).length,
    noteOverlap: [], example: {}, policies: {},
  };
  for (const label of policies) {
    summary.policies[label] = {
      helpful: 0, missed: 0, unwanted: 0, quiet: 0,
      netPromptCharacters: 0, peakAddedCharacters: 0, peakBriefCharacters: 0,
      stressHelpful: 0, stressUnwanted: 0,
    };
  }
  for (const row of rows) {
    const saved = api.updateProfile(db, { level: 'casual', goals: row.goals });
    assert.deepEqual(saved.goals, row.goals);
    const facts = await engine.factsFor(row.request);
    if (row.scope === 'sample' || row.scope === 'other') facts.pitch = { ownGame: false };
    if (row.name === 'typed' || row.name === 'opening-label') {
      coach.policy = 'current';
      const withGoal = coach.brief(facts);
      api.updateProfile(db, { goals: [] });
      const without = coach.brief(facts);
      api.updateProfile(db, { goals: row.goals });
      if (row.name === 'typed') assert.deepEqual(withGoal, without);
      else {
        assert.deepEqual(withGoal.profile.goals, [goal]);
        assert.deepEqual(without.profile?.goals ?? [], []);
      }
    }
    let current;
    for (const policy of policies) {
      const result = await run(row, facts, policy);
      if (policy === 'current') {
        current = result;
        verifyEvidence(current.brief, row.name);
        if (current.invariant.notes.includes(note)) summary.noteOverlap.push(row.name);
      }
      assert.deepEqual(result.invariant, current.invariant, row.name + ' ' + policy);
      const change = result.promptChars - current.promptChars;
      assert.equal(change, result.chars - current.chars);
      const totals = summary.policies[policy];
      totals[result.outcome]++;
      totals.netPromptCharacters += change;
      totals.peakAddedCharacters = Math.max(totals.peakAddedCharacters, change);
      totals.peakBriefCharacters = Math.max(totals.peakBriefCharacters, result.chars);
      if (row.group === 'stress' && result.outcome === 'helpful') totals.stressHelpful++;
      if (row.group === 'stress' && result.outcome === 'unwanted') totals.stressUnwanted++;
      if (row.name === 'typed' && ['current', 'checked'].includes(policy)) summary.example[policy] = result.chars;
      if (process.argv.includes('--details')) console.log(row.name, policy, result.outcome, change);
    }
  }
  const total = db.prepare('SELECT COUNT(*) AS n FROM coach_calls').get().n;
  assert.equal(total, rows.length * policies.length);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM coach_notes').get().n, 1);
  assert.equal(attempts, 0);
  return summary;
}

try {
  const result = await replay();
  if (process.argv.includes('--print')) console.log(JSON.stringify(result, null, 2));
  else {
    const expected = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8'));
    assert.deepEqual(result, expected);
    const scores = Object.entries(result.policies).map(([rule, row]) => ({
      rule, helpful: row.helpful, missed: row.missed, unwanted: row.unwanted, quiet: row.quiet,
      netChars: row.netPromptCharacters, maxAdded: row.peakAddedCharacters,
    }));
    console.table(scores);
    console.log('PASS  90 probes across five policies. All checks match results.json.');
  }
} finally {
  db.close();
}
