import type { CardHit } from '../../cards/catalog';

export interface ScanBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ScanResult {
  language: string;
  setCode: string;
  number: string;
  name: string;
  exact: boolean;
  candidates: CardHit[];
}

export interface ScanSelection {
  lang: CardHit['set']['lang'];
  setId: string;
  cardId: string;
  variantId?: string;
}

export const maxScanCards = 18;
export const scanReadSize = 6;

export async function decodeScanPhoto(file: File) {
  if (file.size > 40_000_000) throw new Error('Фото завелике. Вибери файл до 40 МБ.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
    return image;
  } catch {
    throw new Error('Не вдалося відкрити фото. Спробуй зробити нове або вибрати JPG чи PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fullPhoto: ScanBox = {left: 0, top: 0, right: 1000, bottom: 1000};

export function scanPhotoJpeg(image: HTMLImageElement, box = fullPhoto) {
  const cropped = box !== fullPhoto;
  const maxSide = cropped ? 880 : 2450;
  const limit = cropped ? 248_000 : 890_000;
  const marginX = cropped ? (box.right - box.left) * 0.04 : 0;
  const marginY = cropped ? (box.bottom - box.top) * 0.04 : 0;
  const x = Math.max(0, box.left - marginX) * image.naturalWidth / 1000;
  const y = Math.max(0, box.top - marginY) * image.naturalHeight / 1000;
  const width = Math.min(image.naturalWidth, (box.right + marginX) * image.naturalWidth / 1000) - x;
  const height = Math.min(image.naturalHeight, (box.bottom + marginY) * image.naturalHeight / 1000) - y;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) throw new Error('Браузер не зміг підготувати фото.');

  let scale = Math.min(1, maxSide / Math.max(width, height));
  for (let attempt = 0; attempt < 5; attempt++) {
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', attempt ? .79 : .89);
    if (data.length <= limit && data.startsWith('data:image/jpeg;')) return data;
    scale *= .76;
  }
  throw new Error('Не вдалося підготувати фото. Спробуй інший файл.');
}
