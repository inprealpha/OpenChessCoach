// Checks a try in a second chance on this device, with the browser's Engine alone: away from the
// desktop (kept-chances.svelte.ts), and on the page that needs no install (src/try/).
import { alreadyGraded, answerTo, expecting, gradeTried, mistakeFor, NO_REASONS, reasonsFor, type KnownMistake } from '@chess-coach/shared/chance-answer';
import { playUci } from '@chess-coach/shared/chess';
import type { Look, SecondChanceAnswer } from '@chess-coach/shared/protocol';
import type { Try } from '@chess-coach/shared/second-chance';
import { analyse } from './engine/engine.svelte.ts';

export async function answerHere(mistakes: readonly (KnownMistake & { explained?: string })[], tries: readonly Try[], now: number, uci: string | null, look?: Look): Promise<{ answer: SecondChanceAnswer; logged: Try }> {
  const mistake = mistakeFor(mistakes, uci);
  const tried = uci === null ? null : alreadyGraded(mistake, uci) ?? gradeTried(mistake, uci, await analyse(playUci(mistake.fenBefore, uci)!.fenAfter));
  // The answer counts without its reasons, so a search that fails only leaves them out.
  const search = (fen: string, multiPv?: number) => analyse(fen, undefined, multiPv);
  const why = await reasonsFor(search, mistake, tried).catch(() => NO_REASONS);
  const expected = tried && look && (await expecting(search, tried, look.reply).catch(() => undefined));
  return answerTo(mistake, tried && { ...tried, ...(expected ? { expected } : {}) }, tries, now, why, mistake.explained);
}
