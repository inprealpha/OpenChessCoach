// A Lesson teaches that an open file has no pawns on it, so no Lesson text calls a file open while a
// pawn stands there. Read on the board the text belongs to: after its move, or at the part's start.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { playUci, positionFromFen } from '../src/chess.ts';
import type { LessonData } from '../src/content/lessons.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../../data/lessons/${path}`, import.meta.url), 'utf8')) as T;
const lessons = read<{ id: string }[]>('index.json').map(({ id }) => read<LessonData>(`${id}.json`));

/** The files `text` calls open that have a pawn on them in `fen`. */
function notOpen(text: string, fen: string): string[] {
  const pawns = [...positionFromFen(fen).board.pawn].map((square) => 'abcdefgh'[square % 8]);
  return [...text.matchAll(/(?<!half-)\bopen ([a-h])-file\b/g)].filter(([, file]) => pawns.includes(file)).map(([phrase]) => phrase);
}

const after = (fen: string, uci: string) => playUci(fen, uci)!.fenAfter;

it('calls a file open only when no pawn is on it', () => {
  const texts = lessons.flatMap((lesson) =>
    lesson.parts.flatMap((part) => [
      { at: `${lesson.id} ${part.title}`, text: part.text ?? '', fen: part.fen },
      ...part.nodes.flatMap((node) => [
        { at: `${lesson.id} ${node.mainSan}`, text: node.notes?.text ?? '', fen: after(node.fen, node.main) },
        ...Object.entries(node.wrong ?? {}).map(([uci, text]) => ({ at: `${lesson.id} wrong ${uci}`, text, fen: after(node.fen, uci) })),
      ]),
    ]),
  );
  expect(texts.flatMap(({ at, text, fen }) => notOpen(text, fen).map((phrase) => `${at}: ${phrase}`))).toEqual([]);
});
