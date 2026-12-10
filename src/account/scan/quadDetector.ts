import type { ScanQuad } from './cardQuad';

let detector: Worker | undefined;

export function findCardQuads(image: HTMLImageElement, signal: AbortSignal): Promise<ScanQuad[] | null> {
  if (signal.aborted || typeof Worker === 'undefined') return Promise.resolve(null);
  const gain = 1280 / Math.max(image.naturalWidth, image.naturalHeight);
  const photoWidth = Math.max(1, Math.round(image.naturalWidth * gain));
  const photoHeight = Math.max(1, Math.round(image.naturalHeight * gain));
  const canvas = document.createElement('canvas');
  const width = canvas.width = photoWidth <= 960 ? 960 : 1280;
  const height = canvas.height = photoHeight <= 960 ? 960 : 1280;
  const context = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
  if (!context) return Promise.resolve(null);
  context.fillStyle = 'rgb(114 114 114)';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, photoWidth, photoHeight);

  const {data} = context.getImageData(0, 0, width, height);
  const size = width * height;
  const tensor = new Float32Array(size * 3);
  for (let index = 0; index < size; index++) {
    tensor[index] = data[index * 4] / 255;
    tensor[index + size] = data[index * 4 + 1] / 255;
    tensor[index + 2 * size] = data[index * 4 + 2] / 255;
  }

  return new Promise(resolve => {
    const fallback = () => {
      worker.terminate();
      if (detector === worker) detector = undefined;
      finish(null);
    };
    const finish = (quads: ScanQuad[] | null) => {
      signal.removeEventListener('abort', fallback);
      worker.onmessage = null;
      worker.onerror = null;
      clearTimeout(timeout);
      resolve(quads);
    };
    let worker: Worker;
    try {
      detector ??= new Worker(new URL('./quadDetector.worker.ts', import.meta.url), {type: 'module'});
      worker = detector;
    } catch {
      resolve(null);
      return;
    }
    const timeout = window.setTimeout(fallback, 14_000);
    signal.addEventListener('abort', fallback, {once: true});
    worker.onmessage = ({data}: MessageEvent<ScanQuad[] | null>) => finish(data);
    worker.onerror = fallback;
    try {
      worker.postMessage({data: tensor, width, height, photoWidth, photoHeight}, [tensor.buffer]);
    } catch {
      fallback();
    }
  });
}
