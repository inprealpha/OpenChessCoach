// Stockfish searches are expensive. Replay every submission in CI and compare
// a sample against fresh searches. For all 3,339 use node scripts/prepare-counterplay.ts --check.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gradeMove, isSoundGrade } from '@chess-coach/shared/grader';
import { legalMoves, playLine } from '@chess-coach/shared/chess';
import {
  checkCounterplay, checkRepair, counterplayExample, counterplayLine, counterplaySession, type CounterplayExample,
} from '@chess-coach/shared/counterplay';
import { checkedCounterplayFeedback } from '@chess-coach/shared/counterplay-feedback';
import { CHECK_NODES, replay } from '@chess-coach/shared/counterplay-search';
import { EngineCancelled, type Engine } from '@chess-coach/shared/engine';
import { createNodeEngine } from '../../backend/src/engine/node-engine.ts';
import { stockfishBuild } from '../../../scripts/stockfish-build.ts';
import { preparedExample } from '../src/book/prepared.ts';
import data from '../src/book/prepared.json';

const digest = stockfishBuild(import.meta.url).digest;
const unused = () => { throw new Error('Unexpected live search'); };
const empty: Engine['analyse'] = async fen => ({ fen, depth: 0, lines: [] });

beforeEach(() => { vi.stubGlobal('__COUNTERPLAY_ENGINE__', digest); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('built-in counterplay readings', () => {
  it('uses the reviewed data and the installed worker build', () => {
    expect(data.digest).toBe(digest);
    expect(data.nodes).toBe(CHECK_NODES);
    // Update only after reviewing a fresh generation and its coverage.
    expect(createHash('sha256').update(JSON.stringify(data)).digest('hex'))
      .toBe('ba403013e40a5ca0354ce522400194b35087d4d5860dacdc1b050948026c4edb');
  });

  it('matches unrestricted, restricted, alternative, recapture and mate searches by the real Engine', async () => {
    const engine = await createNodeEngine(1);
    const live = counterplaySession((fen, options) => engine.analyse(fen, options)).search();
    for (const [name, suffix, force] of [
      ['castle', [], undefined], ['castle', [], 'd7d5'],
      ['guard', ['c3a4', 'c5b6', 'a4b6'], 'a7b6'],
      ['bishop', ['h5g4'], 'e1e4'],
      ['knight', ['c6a5', 'f3g5'], 'd8g5'], ['knight', ['c6b4', 'f3g5'], 'b4c6'],
    ] as const) {
      const card = counterplayExample(name);
      const at = replay(card.startFen, [...card.moves, ...suffix])!;
      const saved = preparedExample(name, unused).search();
      const result = await live(at, CHECK_NODES, force);
      expect(result).toBeDefined();
      expect(await saved(at, CHECK_NODES, force)).toEqual(result);
    }
  });

  // Counts are [submitted proofs, accepted, uncertain, legal repairs after a
  // proof, accepted repairs, eligible comparisons, supported captions].
  it.each([
    ['castle', [925, 2, 90, 33, 5, 10, 10]],
    ['guard', [1317, 5, 0, 166, 24, 24, 23]],
    ['bishop', [174, 1, 26, 34, 6, 6, 6]],
    ['knight', [1044, 24, 0, 754, 226, 258, 258]],
  ] as const)('%s grades every reachable answer without a worker', async (name, expected) => {
    const card = counterplayExample(name);
    const session = preparedExample(name, unused);
    let proofs = 0, passed = 0, uncertain = 0, repairs = 0, fixed = 0, compared = 0, shown = 0;
    for (const q of legalMoves(card.fen)) {
      const line = counterplayLine(card, q);
      if (!line) continue;
      const replies: string[] = [];
      for (const r of legalMoves(line.plan.fenAfter)) {
        const proof = await checkCounterplay(card, q, r, session);
        proofs++;
        if (proof.status === 'uncertain') uncertain++;
        if (proof.status === 'accepted') replies.push(r);
      }
      if (!replies.length) continue;
      passed += replies.length;
      for (const move of legalMoves(line.opponent.fenAfter)) {
        repairs++;
        if ((await checkRepair(card, q, move, session)).status !== 'accepted') continue;
        // An accepted move has to be fit to recommend in the rest of the app too.
        const root = replay(card.startFen, [...card.moves, q])!;
        const best = await session.search()(root, CHECK_NODES);
        const chosen = await session.search()(root, CHECK_NODES, move);
        const { grade } = gradeMove({ best: best!.score, played: chosen!.score, isTopMove: best!.uci === move, givesMate: false });
        expect(isSoundGrade(grade), [name, q, move, grade].join(' ')).toBe(true);
        fixed++;
        for (const r of replies) {
          compared++;
          if (await checkedCounterplayFeedback(card, q, r, move, session)) shown++;
        }
      }
    }
    expect([proofs, passed, uncertain, repairs, fixed, compared, shown]).toEqual(expected);
  });
});

describe('no evidence from unrelated or interrupted searches', () => {
  const card = counterplayExample('guard');
  const run = (name: CounterplayExample) => checkCounterplay(card, card.stop, card.reply, preparedExample(name, empty));

  it('falls back for a different exercise, unknown build or changed Engine', async () => {
    expect((await run('knight')).status).toBe('uncertain');
    expect((await run('toString' as CounterplayExample)).status).toBe('uncertain');
    vi.stubGlobal('__COUNTERPLAY_ENGINE__', undefined);
    expect((await run('guard')).status).toBe('uncertain');
    vi.stubGlobal('__COUNTERPLAY_ENGINE__', 'another Engine');
    expect((await run('guard')).status).toBe('uncertain');
  });

  it('separates game histories, starting clocks, node budgets and restrictions', async () => {
    const session = preparedExample('guard', empty);
    const moves = [...card.moves];
    [moves[2], moves[6]] = [moves[6]!, moves[2]!];
    for (const other of [{ ...card, moves }, { ...card, startFen: card.startFen.replace('0 1', '3 1') }]) {
      expect(playLine(other.startFen, other.moves).at(-1)?.fenAfter).toBe(card.fen);
      expect((await checkCounterplay(other, card.stop, card.reply, session)).status).toBe('uncertain');
    }
    const root = replay(card.startFen, card.moves)!;
    expect(await session.search()(root, 6000)).toBeUndefined();
    // This root's best move is saved. A restriction that prevents the plan is absent.
    expect(await session.search()(root, CHECK_NODES)).toBeDefined();
    expect(await session.search()(root, CHECK_NODES, 'c4a6')).toBeUndefined();
    const other = await checkCounterplay(card, 'd3d4', 'd4c5', session);
    expect(other).toMatchObject({ status: 'accepted', repair: 'e5d4' });
    expect((await checkRepair(card, 'd3d4', 'e5d4', session)).status).toBe('accepted');
  });

  it('honors cancellation during a hit and retries an interrupted miss', async () => {
    const stop = new AbortController();
    const hit = checkCounterplay(card, card.stop, card.reply, preparedExample('guard', unused), stop.signal);
    stop.abort();
    await expect(hit).rejects.toBeInstanceOf(EngineCancelled);

    const abort = new AbortController();
    let calls = 0;
    const session = preparedExample('guard', async (fen, options) => {
      if (++calls === 1) {
        expect(options.signal).toBe(abort.signal);
        abort.abort();
      }
      return { fen, depth: 14, lines: [{ pv: ['a7a6'], depth: 14, score: { cp: 0 } }] };
    });
    // Repairs after a proof that didn't pass remain ordinary open requests.
    const repair = (signal?: AbortSignal) => checkRepair(card, card.keep, card.plan, session, signal);
    await expect(repair(abort.signal)).rejects.toBeInstanceOf(EngineCancelled);
    expect((await repair()).status).toBe('accepted');
    expect((await repair()).status).toBe('accepted');
    expect(calls).toBe(2);
  });
});
