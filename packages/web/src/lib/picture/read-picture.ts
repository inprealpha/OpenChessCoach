import modelUrl from '@scoriiu/fenshot/model/chess-tiles-v2.onnx?url';
import { readingOf, type BoardInPicture, type PictureReading } from './board-in-picture.ts';
import type { PictureAsked } from './picture-worker.ts';

/** Reads the board in a picture, on this device. Undefined when there is none it can read. */
export async function readPicture(picture: Blob): Promise<PictureReading | undefined> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error('The model didn’t load.');
  const model = await response.arrayBuffer();
  const worker = new Worker(new URL('./picture-worker.ts', import.meta.url), { type: 'module' });
  try {
    return readingOf(await new Promise<BoardInPicture | null>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<BoardInPicture | null>) => resolve(data);
      worker.onerror = (e) => {
        e.preventDefault();
        reject(new Error('The picture couldn’t be read.'));
      };
      worker.postMessage({ picture, model } satisfies PictureAsked, [model]);
    }));
  } finally {
    worker.terminate();
  }
}

/** The picture in what was pasted or dropped. Text that comes with one, as from a document, is what was meant. */
export function pictureIn(data: DataTransfer | null): File | undefined {
  if (!data || data.getData('text/plain')) return undefined;
  return [...data.files].find((file) => file.type.startsWith('image/'));
}
