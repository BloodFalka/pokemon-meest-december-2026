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
  cardMatch?: boolean;
  printMatch?: boolean;
  subject?: string;
  artworkMatch?: boolean;
  candidates: ScanCandidate[];
}

export interface ScanCandidate extends CardHit {
  set: CardHit['set'] & {official?: number};
  matchingVariantIds?: string[];
  suggestedVariantId?: string;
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

export function scanPositionPhoto(image: HTMLImageElement, box = fullPhoto) {
  const size = 1000;
  const cropWidth = (box.right - box.left) * image.naturalWidth / size;
  const cropHeight = (box.bottom - box.top) * image.naturalHeight / size;
  const scale = size / Math.max(cropWidth, cropHeight);
  const width = cropWidth * scale;
  const height = cropHeight * scale;
  const x = (size - width) / 2;
  const y = (size - height) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) throw new Error('Браузер не зміг підготувати фото.');
  context.fillStyle = '#ddd';
  context.fillRect(0, 0, size, size);
  context.drawImage(image, box.left * image.naturalWidth / size, box.top * image.naturalHeight / size,
    cropWidth, cropHeight, x, y, width, height);
  let jpeg = canvas.toDataURL('image/jpeg', .87);
  if (jpeg.length > 890_000) jpeg = canvas.toDataURL('image/jpeg', .72);
  const toPhoto = (point: number, offset: number, span: number, start: number, end: number) =>
    Math.round(start + Math.max(0, Math.min(1, (point - offset) / span)) * (end - start));
  return {jpeg, restore: (frame: ScanBox): ScanBox => ({
    left: toPhoto(frame.left, x, width, box.left, box.right), right: toPhoto(frame.right, x, width, box.left, box.right),
    top: toPhoto(frame.top, y, height, box.top, box.bottom), bottom: toPhoto(frame.bottom, y, height, box.top, box.bottom),
  })};
}

function liftScanShadows(context: CanvasRenderingContext2D, width: number, photoHeight: number, height: number) {
  const pixels = context.getImageData(0, 0, width, height);
  const {data} = pixels;
  const levels = new Uint32Array(256);
  let samples = 0;
  for (let y = 3; y < photoHeight; y += 8) {
    for (let x = 3; x < width; x += 8) {
      const at = (y * width + x) * 4;
      const light = (54 * data[at] + 183 * data[at + 1] + 19 * data[at + 2]) >> 8;
      levels[light]++;
      samples++;
    }
  }
  const percentile = (fraction: number) => {
    let sum = 0;
    for (let value = 0; value < levels.length; value++) {
      sum += levels[value];
      if (sum >= samples * fraction) return value;
    }
    return 255;
  };
  const highlights = percentile(.90);
  if (!samples || percentile(.5) >= 95 || highlights >= 175) return false;

  // Lift shadows without clipping glare or washing out the small print.
  const gamma = Math.max(.70, Math.min(.94, Math.log(175 / 255) / Math.log(Math.max(1, highlights) / 255)));
  const tone = Uint8Array.from({length: 256}, (_, value) => Math.round(255 * (value / 255) ** gamma));
  for (let at = 0; at < data.length; at += 4) {
    data[at] = tone[data[at]];
    data[at + 1] = tone[data[at + 1]];
    data[at + 2] = tone[data[at + 2]];
  }
  context.putImageData(pixels, 0, 0);
  return true;
}

function encodeScanPhoto(image: HTMLImageElement | HTMLCanvasElement, box: ScanBox, mode: string) {
  const overview = mode === 'overview';
  const thumbnail = mode === 'thumbnail';
  const magnify = mode === 'read';
  const maxSide = overview ? 2450 : thumbnail ? 144 : 880;
  const limit = overview ? 890_000 : 248_000;
  const margin = overview || thumbnail ? 0 : magnify ? .015 : .03;
  const marginX = (box.right - box.left) * margin;
  const marginY = (box.bottom - box.top) * margin;
  const sourceWidth = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const sourceHeight = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  const x = Math.max(0, box.left - marginX) * sourceWidth / 1000;
  const y = Math.max(0, box.top - marginY) * sourceHeight / 1000;
  const width = Math.min(sourceWidth, (box.right + marginX) * sourceWidth / 1000) - x;
  const height = Math.min(sourceHeight, (box.bottom + marginY) * sourceHeight / 1000) - y;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {alpha: false, willReadFrequently: magnify});
  if (!context) throw new Error('Браузер не зміг підготувати фото.');

  let scale = Math.min(magnify ? 2.2 : 1, maxSide / Math.max(width, height));
  for (let attempt = 0; attempt < 5; attempt++) {
    const cardWidth = Math.max(1, Math.round(width * scale));
    const cardHeight = Math.max(1, Math.round(height * scale));
    const footerHeight = magnify ? Math.max(12, Math.round(cardHeight * .25)) : 0;
    let dark = false;
    canvas.width = cardWidth;
    canvas.height = cardHeight + footerHeight;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, x, y, width, height, 0, 0, cardWidth, cardHeight);
    if (magnify) {
      const footerTop = y + height * .84;
      context.drawImage(image, x, footerTop, width * .55, height * .16, 0, cardHeight + 5, cardWidth, footerHeight - 5);
      dark = liftScanShadows(context, cardWidth, cardHeight, canvas.height);
    }
    const data = canvas.toDataURL('image/jpeg', attempt ? .79 : .89);
    if (data.length <= limit && data.startsWith('data:image/jpeg;')) return {jpeg: data, dark};
    scale *= .76;
  }
  throw new Error('Не вдалося підготувати фото. Спробуй інший файл.');
}

export function scanPhotoJpeg(image: HTMLImageElement | HTMLCanvasElement, box = fullPhoto, mode = box === fullPhoto ? 'overview' : 'crop') {
  return encodeScanPhoto(image, box, mode).jpeg;
}

export function scanReadingPhoto(image: HTMLImageElement | HTMLCanvasElement, box: ScanBox) {
  return encodeScanPhoto(image, box, 'read');
}

type PhotoBand = {start: number; end: number};

function photoBands(counts: Uint16Array, minimum: number, size: number) {
  const bands: PhotoBand[] = [];
  for (let position = 0; position < counts.length; position++) {
    if (counts[position] < minimum) continue;
    const previous = bands.at(-1);
    if (previous && position - previous.end <= 3) previous.end = position + 1;
    else bands.push({start: position, end: position + 1});
  }
  return bands.filter(band => band.end - band.start >= size);
}

export function findScanGrid(image: HTMLImageElement): ScanBox[] {
  const scale = 360 / Math.max(image.naturalWidth, image.naturalHeight);
  const width = Math.round(image.naturalWidth * scale);
  const height = Math.round(image.naturalHeight * scale);
  if (width < 110 || height < 110) return [];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) return [];
  context.drawImage(image, 0, 0, width, height);
  const {data} = context.getImageData(0, 0, width, height);
  const pixel = (x: number, y: number) => 4 * (y * width + x);
  const perimeter = [
    ...Array.from({length: width}, (_, x) => [pixel(x, 0), pixel(x, height - 1)]).flat(),
    ...Array.from({length: height}, (_, y) => [pixel(0, y), pixel(width - 1, y)]).flat(),
  ];
  const backgrounds = new Map<number, {pixel: number; count: number}>();
  for (const at of perimeter) {
    const key = (data[at] >> 4) * 256 + (data[at + 1] >> 4) * 16 + (data[at + 2] >> 4);
    const found = backgrounds.get(key);
    if (found) found.count++;
    else backgrounds.set(key, {pixel: at, count: 1});
  }
  const background = [...backgrounds.values()].sort((a, b) => b.count - a.count)[0];
  const plain = background && background.count >= perimeter.length * .67;
  const foreground = new Uint8Array(width * height);
  const rows = new Uint16Array(height);
  const columns = new Uint16Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = pixel(x, y);
      const distance = Math.abs(data[at] - data[background.pixel]) + Math.abs(data[at + 1] - data[background.pixel + 1])
        + Math.abs(data[at + 2] - data[background.pixel + 2]);
      const saturation = Math.max(data[at], data[at + 1], data[at + 2]) - Math.min(data[at], data[at + 1], data[at + 2]);
      if (plain ? distance < 71 : saturation < 40) continue;
      foreground[at / 4] = 1;
      rows[y]++;
      columns[x]++;
    }
  }
  const xBands = photoBands(columns, height * (plain ? .29 : .11), width * .075);
  const yBands = photoBands(rows, width * (plain ? .29 : .11), height * .14);
  const count = xBands.length * yBands.length;
  if (count < 6 || count > maxScanCards || xBands.length < 2 || yBands.length < 2) return [];

  const boxes: ScanBox[] = [];
  for (const row of yBands) {
    for (const column of xBands) {
      const boxWidth = column.end - column.start;
      const boxHeight = row.end - row.start;
      const aspect = boxWidth / boxHeight;
      if (aspect < .60 || aspect > .83) return [];
      let covered = 0;
      for (let y = row.start; y < row.end; y++) {
        for (let x = column.start; x < column.end; x++) covered += foreground[y * width + x];
      }
      if (covered < (plain ? .62 : .18) * boxWidth * boxHeight) continue;
      const padX = plain ? 0 : boxWidth * .05;
      const padTop = plain ? 0 : boxHeight * .06;
      const padBottom = plain ? 0 : boxHeight * .10;
      boxes.push({
        left: Math.max(0, Math.round(1000 * (column.start - padX) / width)),
        right: Math.min(1000, Math.round(1000 * (column.end + padX) / width)),
        top: Math.max(0, Math.round(1000 * (row.start - padTop) / height)),
        bottom: Math.min(1000, Math.round(1000 * (row.end + padBottom) / height)),
      });
    }
  }
  return boxes.length >= 6 ? boxes : [];
}

export function fitScanFrames(image: HTMLImageElement, boxes: ScanBox[]): ScanBox[] {
  if (!boxes.length) return boxes;
  const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.round(image.naturalWidth * scale);
  const height = Math.round(image.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) return boxes;
  context.drawImage(image, 0, 0, width, height);
  const {data} = context.getImageData(0, 0, width, height);
  const pixels = boxes.map(box => ({
    left: Math.round(box.left * width / 1000), right: Math.round(box.right * width / 1000),
    top: Math.round(box.top * height / 1000), bottom: Math.round(box.bottom * height / 1000),
  }));

  function fitEdge(box: ScanBox, edge: keyof ScanBox) {
    const vertical = edge === 'left' || edge === 'right';
    const start = vertical ? 'left' : 'top';
    const end = vertical ? 'right' : 'bottom';
    const crossStart = vertical ? 'top' : 'left';
    const crossEnd = vertical ? 'bottom' : 'right';
    const near = edge === start;
    const size = box[end] - box[start];
    const length = box[crossEnd] - box[crossStart];
    const offset = Math.max(2, Math.round(size * .018));
    const radius = Math.max(3, Math.round(size * .105));
    const from = Math.round(box[crossStart] + length * .16);
    const to = Math.round(box[crossEnd] - length * .16);
    if (to - from < 12) return box[edge];

    let low = Math.max(offset, box[edge] - radius);
    let high = Math.min((vertical ? width : height) - 1 - offset, box[edge] + radius);
    for (const neighbor of pixels) {
      if (neighbor === box || Math.min(neighbor[crossEnd], to) - Math.max(neighbor[crossStart], from) < (to - from) / 2) continue;
      const center = (neighbor[start] + neighbor[end]) / 2;
      if (near && center < box[start]) low = Math.max(low, Math.floor((box[edge] + neighbor[end]) / 2));
      if (!near && center > box[end]) high = Math.min(high, Math.ceil((box[edge] + neighbor[start]) / 2));
    }
    let best = {position: box[edge], score: 0};
    for (let position = low; position <= high; position++) {
      let score = 0;
      let support = 0;
      for (let across = from; across < to; across++) {
        const at = vertical ? across * width + position : position * width + across;
        const delta = offset * (vertical ? 1 : width);
        const a = (at - delta) * 4;
        const b = (at + delta) * 4;
        const difference = (Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])) / 3;
        score += Math.min(65, difference);
        if (difference >= 25) support++;
      }
      score = score / (to - from) - 5 * Math.abs(position - box[edge]) / radius;
      if (support >= (to - from) * .54 && score > best.score) best = {position, score};
    }
    return best.score >= 24 ? best.position : box[edge];
  }

  return pixels.map((box, index) => {
    const left = fitEdge(box, 'left');
    const right = fitEdge(box, 'right');
    const top = fitEdge(box, 'top');
    const bottom = fitEdge(box, 'bottom');
    const aspect = (right - left) / (bottom - top);
    const original = boxes[index];
    if (aspect < .54 || aspect > .94) return original;
    // Keep the original normalized coordinate when no edge was found.
    const normalize = (edge: keyof ScanBox, value: number, size: number) =>
      value === box[edge] ? original[edge] : Math.round(1000 * value / size);
    return {left: normalize('left', left, width), right: normalize('right', right, width),
      top: normalize('top', top, height), bottom: normalize('bottom', bottom, height)};
  });
}
