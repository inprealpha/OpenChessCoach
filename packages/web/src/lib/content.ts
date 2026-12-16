// Lesson and Puzzle data ship inside the web app, so they can be browsed offline (ADR 0003).
import type { CatalogueItem } from '@chess-coach/shared/content/course';
import type { LessonData } from '@chess-coach/shared/content/lessons';
import type { PuzzleFile } from '@chess-coach/shared/content/puzzles';
import catalogue from '../../../../data/lessons/index.json';
import openingUrl from '../../../../data/puzzles.json?url';
import themeUrl from '../../../../data/theme-puzzles.json?url';

/** Every Lesson, in the course's suggested order (ADR 0012). */
export const lessonCatalogue = catalogue as CatalogueItem[];

// Some browsers remember a failed dynamic import for this document's
// lifetime. Fetch JSON directly so reconnecting can retry without a reload.
const lessonFiles = import.meta.glob<string>(['../../../../data/lessons/*.json', '!../../../../data/lessons/index.json'], {
  eager: true, query: '?url', import: 'default',
});
const loaded = new Map<string, Promise<unknown>>();

async function fetchFile(url: string): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8_000);
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (response.status === 404) window.dispatchEvent(new Event('missing-content'));
    if (!response.ok) throw new Error('Content unavailable');
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function content<T>(url: string): Promise<T> {
  const pending = loaded.get(url) ?? fetchFile(url).catch((err) => {
    loaded.delete(url);
    throw err;
  });
  loaded.set(url, pending);
  return pending as Promise<T>;
}

export async function loadLesson(id: string): Promise<LessonData | undefined> {
  const url = lessonFiles[`../../../../data/lessons/${id}.json`];
  return url ? content<LessonData>(url) : undefined;
}

/** The opening Puzzles and the Theme and endgame Puzzles together. */
export async function loadPuzzles(): Promise<PuzzleFile> {
  const [a, b] = await Promise.all([content<PuzzleFile>(openingUrl), content<PuzzleFile>(themeUrl)]);
  return { source: a.source, licence: a.licence, puzzles: [...a.puzzles, ...b.puzzles] };
}
