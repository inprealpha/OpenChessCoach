// What a game's record says about its players, and a game the owner didn't play told about by colour (#33).
import { describe, expect, it } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import { SYSTEM_PROMPT, userPrompt } from '../src/coach/prompts.ts';
import { gameRatings, ownersGame, pgnHeaders, poolOf } from '../src/game-record.ts';
import { updateProfile } from '../src/profile.ts';
import { client, instance, rows, reviewed } from './helpers.ts';

/** A Lichess game between two named players, with their ratings and a time control. */
function lichessPgn(white: string, black: string, whiteElo: string, blackElo: string, timeControl = '600+0'): string {
  return `[Event "Rated game"]\n[Site "https://lichess.org/abcd1234"]\n[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n[WhiteElo "${whiteElo}"]\n[BlackElo "${blackElo}"]\n[TimeControl "${timeControl}"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n`;
}

function briefs(app: Awaited<ReturnType<typeof instance>>, job: string): Brief[] {
  return rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls WHERE job = ? ORDER BY id', job).map((r) => JSON.parse(r.brief) as Brief);
}

describe("a game's rating pool", () => {
  it("follows each site's rule: the base time plus 40 times the increment", () => {
    expect(poolOf('lichess', '15+0')).toBe('ultraBullet');
    expect(poolOf('lichess', '60+1')).toBe('bullet');
    expect(poolOf('lichess', '300+3')).toBe('blitz');
    expect(poolOf('lichess', '600+0')).toBe('rapid');
    expect(poolOf('lichess', '1800+30')).toBe('classical');
    expect(poolOf('lichess', '-')).toBe('correspondence');
    expect(poolOf('chesscom', '60')).toBe('chess_bullet');
    expect(poolOf('chesscom', '180+2')).toBe('chess_blitz');
    // 2 | 12 is 10 minutes in all: rapid on chess.com.
    expect(poolOf('chesscom', '120+12')).toBe('chess_rapid');
    expect(poolOf('chesscom', '1/86400')).toBe('chess_daily');
    expect(poolOf('chesscom', undefined)).toBeUndefined();
  });

  it("reads each side's rating, the site and the pool from the game's record", () => {
    // The sample game names Lichess and its pool in its Event.
    expect(gameRatings({ source: 'sample', pgn: SAMPLE_GAME_PGN })).toEqual({ white: 1456, black: 1645, site: 'lichess', pool: 'classical' });
    expect(gameRatings({ source: 'lichess', pgn: lichessPgn('a', 'b', '?', '1500', '180+2') })).toEqual({ black: 1500, site: 'lichess', pool: 'blitz' });
    expect(gameRatings({ source: 'chesscom', pgn: '[Site "Chess.com"]\n[WhiteElo "1200"]\n[BlackElo "1250"]\n[TimeControl "600"]\n\n1. e4 1-0' })).toEqual({
      white: 1200, black: 1250, site: 'chesscom', pool: 'chess_rapid',
    });
    // An Engine Game's PGN is the app's own.
    expect(gameRatings({ source: 'engine', pgn: '[WhiteElo "1500"]\n\n1. e4 *' })).toEqual({});
    expect(pgnHeaders('[White "a \\"b\\""]\n[Black "c"]\n\n1. e4 { [WhiteElo "9"] } e5')).toEqual({ White: 'a "b"', Black: 'c' });
  });

  it("takes a game as the owner's unless their account's site shows it is someone else's", () => {
    const friends = { white: 'Friend', black: 'Rival' };
    const linked = { ratingSource: { site: 'lichess' as const, username: 'owner' } };
    expect(ownersGame(linked, { source: 'lichess', ...friends })).toBe(false);
    expect(ownersGame(linked, { source: 'lichess', white: 'Rival', black: 'OWNER' })).toBe(true);
    // No account, another site, or a pasted PGN: the app can't tell, so it is the owner's as before.
    expect(ownersGame({ ratingSource: null }, { source: 'lichess', ...friends })).toBe(true);
    expect(ownersGame({ ratingSource: { site: 'chesscom', username: 'owner' } }, { source: 'lichess', ...friends })).toBe(true);
    expect(ownersGame(linked, { source: 'pgn', ...friends })).toBe(true);
  });
});

describe('the level a Review is written for', () => {
  it.each([[600, 'beginner'], [2600, 'club']] as const)('follows a linked rating of %i, and the questions stay plain', async (rating, level) => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    updateProfile(app.app.db, { level: 'casual', rating: { site: 'lichess', username: 'me', rating, pool: 'rapid' } });
    // The rating this game gives the Player is another one: the Review goes by the account's.
    const { game } = await c.request('games.importPgn', { pgn: lichessPgn('them', 'me', '1500', '1450'), playerSide: 'black' });
    const review = await reviewed(c, game.id);
    const move = review.moves[5]!;
    const question = 'How could I spot their reply?';
    await c.request('coach.ask', {
      job: 'why', gameId: game.id, playerSide: 'black', question,
      fen: move.fenBefore, moveUci: move.uci, recentMoves: review.moves.slice(0, 5).map((m) => m.san),
    });
    const [why] = briefs(app, 'why');
    expect(why).toMatchObject({ level, rating, question, move: { san: 'Nf6' } });
    expect(why?.replies?.[0]?.san).toBe('Qxf7#');
    expect(SYSTEM_PROMPT).toContain('everyday words at every level');
    expect(userPrompt(why!)).toContain('Answer the question directly');
    expect(userPrompt(why!)).toContain('Aim for 30 words unless asked for detail');
    // A Review moment: the one thing the Player missed, then the better move, and no general advice.
    const moment = userPrompt(briefs(app, 'review-moment')[0]!);
    expect(moment).toContain('Find the crux');
    expect(moment).toContain('40 words at most');
    for (const prompt of [moment, userPrompt(why!)]) {
      expect(prompt).toContain('general advice');
      expect(prompt).not.toMatch(/next time|before such a move/);
    }
  });
});

describe("a game the owner didn't play", () => {
  it('is told about by colour, and doesn’t count as theirs', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    // The owner's account is on Lichess; a friend's game names neither side by it.
    updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1200, pool: 'rapid' } });
    await c.request('games.importUser', { site: 'lichess', username: 'CoachVerify' });
    const friends = rows<{ id: number }>(app, "SELECT id FROM games WHERE source_id = 'wvkkfh56'")[0]?.id as number;
    const review = await reviewed(c, friends);
    // CoachVerify had Black in this game: the Review follows Black, named by colour.
    expect(review.overview?.text).toMatch(/^Black's Move Grades: .*\. White's: /);
    for (const b of [...briefs(app, 'review-overview'), ...briefs(app, 'review-moment')]) expect(b).toMatchObject({ ownGame: false, playerSide: 'black' });
    for (const m of review.moments) {
      expect(m.explanation).toMatch(/^Black’s /);
      expect(m.explanation).not.toMatch(/\byou(r)?\b/i);
    }
    expect(rows(app, 'SELECT counted FROM reviews WHERE game_id = ?', friends)).toEqual([{ counted: 0 }]);
    const own = rows<{ id: number }>(app, "SELECT id FROM games WHERE source_id = 'iinnkv77'")[0]?.id as number;
    updateProfile(app.app.db, { rating: { site: 'lichess', username: 'CoachVerify', rating: 1500, pool: 'rapid' } });
    await reviewed(c, own);
    expect(rows(app, 'SELECT counted FROM reviews WHERE game_id = ?', own)).toEqual([{ counted: 1 }]);
  });

  it("is the owner's own game when it names their account", async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    updateProfile(app.app.db, { rating: { site: 'lichess', username: 'coachverify', rating: 1500, pool: 'rapid' } });
    await c.request('games.importUser', { site: 'lichess', username: 'CoachVerify' });
    const own = rows<{ id: number }>(app, "SELECT id FROM games WHERE source_id = 'wvkkfh56'")[0]?.id as number;
    const review = await reviewed(c, own);
    expect(review.overview?.text).toMatch(/^Your Move Grades: /);
    for (const b of briefs(app, 'review-moment')) expect(b).not.toHaveProperty('ownGame');
  });
});
