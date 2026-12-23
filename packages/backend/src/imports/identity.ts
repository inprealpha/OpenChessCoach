import type { GameSource } from '@chess-coach/shared/protocol';

export const CHESSCOM_GAME = /^https?:\/\/(?:www\.)?chess\.com\/game\/((?:live|daily)\/\d+)(?:[/?#]|$)/i;
// A Lichess URL can include four private characters after the eight-character game id.
const LICHESS_GAME = /^https?:\/\/(?:www\.)?lichess\.org\/([a-z0-9]{8})(?:[a-z0-9]{4})?(?:[/?#]|$)/i;

/** An actual site game id, shared by a username import and a PGN export. A tournament
 * name or a bare site URL cannot tell two games played on the same day apart. */
export function siteIdentity(headers: Record<string, string>, source: GameSource, sourceId: string): string | undefined {
  if (source === 'lichess') return `lichess:${sourceId}`;
  const chess = [sourceId, headers.Link, headers.Site].map((s) => CHESSCOM_GAME.exec(s ?? '')?.[1]).find(Boolean);
  if (chess) return `chesscom:${chess.toLowerCase()}`;
  if (source === 'pgn') {
    const lichess = LICHESS_GAME.exec(headers.Site ?? '') ?? LICHESS_GAME.exec(headers.Link ?? '');
    if (lichess) return `lichess:${lichess[1]}`;
  }
  return undefined;
}

/** Only a contradiction counts. A PGN without names or a date can still be the same game. */
export function differentPlayersOrDate(a: Record<string, string>, b: Record<string, string>): boolean {
  const differs = (left: string | undefined, right: string | undefined) => {
    const x = left?.trim().toLowerCase(), y = right?.trim().toLowerCase();
    return Boolean(x && y && !x.includes('?') && !y.includes('?') && x !== y);
  };
  return differs(a.White, b.White) || differs(a.Black, b.Black) || differs(a.Round, b.Round)
    || differs(a.UTCDate ?? a.Date, b.UTCDate ?? b.Date) || differs(a.UTCTime, b.UTCTime);
}
