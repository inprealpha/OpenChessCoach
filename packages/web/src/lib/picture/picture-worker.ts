// Finds the board in a picture and reads what stands on it, beside the page. Nothing leaves the device.
import { extractTiles, probsToPlacement, recognizeGray, rgbaToGray } from '@scoriiu/fenshot';
import type { BoardInPicture } from './board-in-picture.ts';
import { drawnDigits, sideByNumbers } from './edge-numbers.ts';
import { tileNetwork } from './tile-network.ts';

export interface PictureAsked {
  picture: Blob;
  model: ArrayBuffer;
}

/** As large as the package looks for a board in: more only takes longer. */
const LONGEST_SIDE = 1600;
/** The board alone, small, for the Player to compare with. */
const CUT_SIDE = 384;

async function read({ picture, model }: PictureAsked): Promise<BoardInPicture | null> {
  const image = await createImageBitmap(picture);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const [width, height] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  const canvas = new OffscreenCanvas(width, height).getContext('2d')!;
  // What a picture leaves see-through would count as black.
  canvas.fillStyle = 'white';
  canvas.fillRect(0, 0, width, height);
  canvas.drawImage(image, 0, 0, width, height);
  const grey = rgbaToGray(canvas.getImageData(0, 0, width, height).data, width, height);
  const network = tileNetwork(model);
  const found = await recognizeGray(grey, (corners) => Promise.resolve(probsToPlacement(network(extractTiles(grey, corners)))));
  if (!found) return null;
  const { x0, y0, x1, y1 } = found.corners;
  const cut = new OffscreenCanvas(CUT_SIDE, CUT_SIDE);
  cut.getContext('2d')!.drawImage(image, x0 / scale, y0 / scale, (x1 - x0) / scale, (y1 - y0) / scale, 0, 0, CUT_SIDE, CUT_SIDE);
  return { placement: found.placement, confidences: found.confidences, numbered: sideByNumbers(grey, found.corners, drawnDigits()), cut: await cut.convertToBlob() };
}

self.onmessage = ({ data }: MessageEvent<PictureAsked>) => {
  void read(data).then(
    (found) => self.postMessage(found),
    // Not a picture this browser can open: the same to the Player as one with no board.
    () => self.postMessage(null),
  );
};
