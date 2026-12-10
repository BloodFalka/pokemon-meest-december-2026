import type { ScanBox } from './photo';

export interface ScanPoint { x: number; y: number }
export type ScanQuad = [ScanPoint, ScanPoint, ScanPoint, ScanPoint];

export function quadBounds(quad: ScanQuad): ScanBox {
  return {
    left: Math.max(0, Math.floor(Math.min(...quad.map(point => point.x)))),
    top: Math.max(0, Math.floor(Math.min(...quad.map(point => point.y)))),
    right: Math.min(1000, Math.ceil(Math.max(...quad.map(point => point.x)))),
    bottom: Math.min(1000, Math.ceil(Math.max(...quad.map(point => point.y)))),
  };
}

export function quadPoints(quad: ScanQuad, box: ScanBox) {
  return quad.map(point => [
    (point.x - box.left) / (box.right - box.left) * 100,
    (point.y - box.top) / (box.bottom - box.top) * 100,
  ].join(',')).join(' ');
}

export function straightenScanCard(image: HTMLImageElement, quad: ScanQuad, box: ScanBox) {
  const x = box.left * image.naturalWidth / 1000;
  const y = box.top * image.naturalHeight / 1000;
  const width = (box.right - box.left) * image.naturalWidth / 1000;
  const height = (box.bottom - box.top) * image.naturalHeight / 1000;
  const scale = Math.min(1, 940 / Math.max(width, height));
  const source = document.createElement('canvas');
  source.width = Math.ceil(width * scale);
  source.height = Math.ceil(height * scale);
  const input = source.getContext('2d', {alpha: false, willReadFrequently: true});
  if (!input || source.width < 2 || source.height < 2) return null;
  input.drawImage(image, x, y, width, height, 0, 0, source.width, source.height);

  const points = quad.map(point => ({
    x: (point.x - box.left) * source.width / (box.right - box.left),
    y: (point.y - box.top) * source.height / (box.bottom - box.top),
  }));
  const side = (a: ScanPoint, b: ScanPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const edges = points.map((point, index) => side(point, points[(index + 1) % 4]));
  const [a, b, c, d] = edges[0] + edges[2] > edges[1] + edges[3]
    ? [points[1], points[2], points[3], points[0]]
    : points;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1) return null;
  // Homography from the upright card's unit square to its four photo corners.
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  const xx = b.x * (g + 1) - a.x, xy = d.x * (h + 1) - a.x;
  const yx = b.y * (g + 1) - a.y, yy = d.y * (h + 1) - a.y;

  const card = document.createElement('canvas');
  card.height = Math.max(2, Math.min(880, Math.round(Math.max(side(a, d), side(b, c)))));
  card.width = Math.max(2, Math.round(card.height * 63 / 88));
  const output = card.getContext('2d', {alpha: false});
  if (!output) return null;
  const packed = output.createImageData(card.width, card.height);
  const sourcePixels = input.getImageData(0, 0, source.width, source.height).data;
  for (let row = 0; row < card.height; row++) {
    const v = (row + .5) / card.height;
    for (let col = 0; col < card.width; col++) {
      const u = (col + .5) / card.width;
      const den = g * u + h * v + 1;
      const px = Math.max(0, Math.min(source.width - 1, (xx * u + xy * v + a.x) / den));
      const py = Math.max(0, Math.min(source.height - 1, (yx * u + yy * v + a.y) / den));
      const ux = Math.floor(px), uy = Math.floor(py);
      const sx = px - ux, sy = py - uy;
      const at = (uy * source.width + ux) * 4;
      const right = ux + 1 === source.width ? 0 : 4;
      const below = uy + 1 === source.height ? 0 : source.width * 4;
      const offset = (row * card.width + col) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const q = at + channel;
        const upper = sourcePixels[q] * (1 - sx) + sourcePixels[q + right] * sx;
        const lower = sourcePixels[q + below] * (1 - sx) + sourcePixels[q + below + right] * sx;
        packed.data[offset + channel] = upper * (1 - sy) + lower * sy;
      }
      packed.data[offset + 3] = 255;
    }
  }
  output.putImageData(packed, 0, 0);
  return card;
}
