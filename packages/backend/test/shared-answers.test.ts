import { expect, it } from 'vitest';
import { SharedAnswers } from '../src/coach/shared-answers.ts';

function writer() {
  const writing: { signal: AbortSignal; done: (text: string) => void; fail: (err: Error) => void }[] = [];
  const write = (signal: AbortSignal) => new Promise<string>((done, fail) => writing.push({ signal, done, fail }));
  return { writing, write };
}

it('writes an answer once for all who ask, and stops only when nobody waits any more', async () => {
  const answers = new SharedAnswers<string>(5);
  const { writing, write } = writer();
  const [first, second] = [new AbortController(), new AbortController()];
  const asked = [answers.get('a', first.signal, write), answers.get('a', second.signal, write)];
  expect(writing).toHaveLength(1);
  first.abort();
  await expect(asked[0]).rejects.toThrow();
  expect(writing[0]!.signal.aborted).toBe(false);
  expect(answers.known('a')).toBeUndefined();
  writing[0]!.done('Because.');
  expect(await asked[1]).toBe('Because.');
  expect(answers.known('a')).toBe('Because.');
  expect(await answers.get('a', undefined, write)).toBe('Because.');

  const alone = answers.get('b', second.signal, write);
  second.abort();
  await expect(alone).rejects.toThrow();
  expect(writing[1]!.signal.aborted).toBe(true);
  // The next to ask starts afresh.
  void answers.get('b', undefined, write).catch(() => undefined);
  expect(writing).toHaveLength(3);
});

it('keeps nothing that failed, and only the newest', async () => {
  const answers = new SharedAnswers<string>(2);
  await expect(answers.get('a', undefined, () => Promise.reject(new Error('down')))).rejects.toThrow('down');
  for (const key of ['a', 'b', 'c']) await answers.get(key, undefined, () => Promise.resolve(key));
  expect(['a', 'b', 'c'].map((key) => answers.known(key))).toEqual([undefined, 'b', 'c']);
});
