import { maxScanCards } from './photo';
import type { ScanBox } from './photo';

const area = (box: ScanBox) => (box.right - box.left) * (box.bottom - box.top);
const centerX = (box: ScanBox) => (box.left + box.right) / 2;
const centerY = (box: ScanBox) => (box.top + box.bottom) / 2;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function scanIntersection(a: ScanBox, b: ScanBox) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

export function scanReadingOrder(boxes: ScanBox[]) {
  const rows: ScanBox[][] = [];
  const height = median(boxes.map(box => box.bottom - box.top));
  for (const box of [...boxes].sort((a, b) => centerY(a) - centerY(b))) {
    const row = rows.find(items => Math.abs(centerY(items[0]) - centerY(box)) <= height * .37);
    if (row) row.push(box);
    else rows.push([box]);
  }
  return rows.map(row => row.sort((a, b) => centerX(a) - centerX(b)));
}

interface Outline {
  box: ScanBox;
  strength: number;
  samples: number;
}

function outlineLayout(outlines: Outline[]) {
  const boxes = outlines.filter(item => item.samples >= 2).sort((a, b) => b.samples - a.samples || b.strength - a.strength)
    .reduce<ScanBox[]>((found, {box}) => {
      if (found.length < maxScanCards && found.every(other => scanIntersection(box, other) < .22 * Math.min(area(box), area(other)))) {
        found.push(box);
      }
      return found;
    }, []);
  if (!boxes.length) return {boxes, complete: false};
  const rows = scanReadingOrder(boxes);
  const typicalWidth = median(boxes.map(box => box.right - box.left));
  const typicalHeight = median(boxes.map(box => box.bottom - box.top));
  const columns = rows[0]?.length ?? 0;
  const spreadWidth = Math.max(...boxes.map(box => box.right)) - Math.min(...boxes.map(box => box.left));
  const spreadHeight = Math.max(...boxes.map(box => box.bottom)) - Math.min(...boxes.map(box => box.top));
  const complete = spreadWidth >= 680 && spreadHeight >= 690 && rows.length >= 2 && columns >= 2
    && rows.every((row, rowIndex) => row.length === columns
    && (rowIndex === 0 || centerY(row[0]) - centerY(rows[rowIndex - 1][0]) <= typicalHeight * 1.60)
    && row.every((box, column) => Math.abs(centerX(box) - centerX(rows[0][column])) <= typicalWidth * .30
      && (box.right - box.left) >= typicalWidth * .71 && (box.bottom - box.top) >= typicalHeight * .78
      && (column === 0 || centerX(box) - centerX(row[column - 1]) <= typicalWidth * 1.60)))
    && boxes.reduce((sum, box) => sum + area(box), 0) >= 350_000;
  return {boxes: rows.flat(), complete};
}

/**
 * Find card-sized dark contours across several exposure levels. A complete,
 * consistently spaced grid can stand on its own. Other contours are only hints
 * for the vision detector, since a light or partly occluded card may lack a border.
 */
export function findCardEdges(image: HTMLImageElement) {
  const scale = Math.min(1, 450 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context || width < 100 || height < 100) return {boxes: [], complete: false};
  context.drawImage(image, 0, 0, width, height);

  const {data} = context.getImageData(0, 0, width, height);
  const light = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let at = 0; at < light.length; at++) {
    const rgb = at * 4;
    const value = light[at] = (54 * data[rgb] + 183 * data[rgb + 1] + 19 * data[rgb + 2]) >> 8;
    histogram[value]++;
  }
  const thresholds = new Set<number>();
  let level = 0;
  let count = histogram[0];
  let initialLimit = 0;
  for (const percentile of [.27, .32, .37, .42, .47, .52, .57, .61, .64, .66, .68, .72, .76]) {
    while (level < 255 && count < light.length * percentile) count += histogram[++level];
    thresholds.add(level);
    if (percentile === .57) initialLimit = level;
  }

  const outlines: Outline[] = [];
  const queue = new Int32Array(light.length);
  const remaining = new Uint8Array(light.length);
  const horizontalSupport = new Uint8Array(width);
  const verticalSupport = new Uint8Array(height);

  for (const threshold of thresholds) {
    for (let i = 0; i < light.length; i++) remaining[i] = Number(light[i] < threshold);
    for (let start = 0; start < remaining.length; start++) {
      if (!remaining[start]) continue;
      queue[0] = start;
      remaining[start] = 0;
      let length = 1;
      let left = width, top = height, right = 0, bottom = 0;
      function visit(position: number) {
        if (remaining[position]) {
          remaining[position] = 0;
          queue[length++] = position;
        }
      }
      for (let offset = 0; offset < length; offset++) {
        const at = queue[offset];
        const x = at % width;
        const y = Math.floor(at / width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
        if (x > 0) visit(at - 1);
        if (x < width - 1) visit(at + 1);
        if (y > 0) visit(at - width);
        if (y < height - 1) visit(at + width);
      }
      const cardWidth = right - left + 1;
      const cardHeight = bottom - top + 1;
      const size = cardWidth * cardHeight;
      const aspect = cardWidth / cardHeight;
      if (left < 3 || top < 3 || right >= width - 3 || bottom >= height - 3
        || size < width * height * .016 || size > width * height * .56
        || aspect < .53 || aspect > .94 || length < size * .29) continue;

      // Each bit describes whether a narrow band just inside one of the edges
      // is supported by the same component, ignoring the rounded corners.
      horizontalSupport.fill(0, left, right + 1);
      verticalSupport.fill(0, top, bottom + 1);
      for (let offset = 0; offset < length; offset++) {
        const x = queue[offset] % width;
        const y = Math.floor(queue[offset] / width);
        if (x < left + cardWidth * .14) verticalSupport[y] |= 1;
        if (x > right - cardWidth * .14) verticalSupport[y] |= 2;
        if (y < top + cardHeight * .14) horizontalSupport[x] |= 1;
        if (y > bottom - cardHeight * .14) horizontalSupport[x] |= 2;
      }
      const support = (band: Uint8Array, start: number, span: number) => {
        let first = 0, second = 0;
        const from = Math.ceil(start + span * .17);
        const to = Math.floor(start + span * .83);
        for (let i = from; i < to; i++) {
          first += band[i] & 1;
          second += (band[i] & 2) >> 1;
        }
        return [first / (to - from), second / (to - from)];
      };
      const edges = [...support(horizontalSupport, left, cardWidth), ...support(verticalSupport, top, cardHeight)];
      const actualEdges = edges.map((coverage, edge) => {
        if (coverage >= .57) return coverage;
        const horizontal = edge < 2;
        const line = [top, bottom, left, right][edge];
        const start = horizontal ? left : top;
        const span = horizontal ? cardWidth : cardHeight;
        const from = Math.ceil(start + span * .20);
        const to = Math.floor(start + span * .80);
        const step = horizontal ? width : 1;
        let contrast = 0;
        for (let position = from; position < to; position++) {
          const at = horizontal ? line * width + position : position * width + line;
          if (Math.abs(light[at - 2 * step] - light[at + 2 * step]) >= 21) contrast++;
        }
        return Math.max(coverage, contrast / (to - from));
      });
      if (actualEdges.filter(edge => edge >= .57).length < 3) continue;
      const strength = actualEdges.reduce((sum, edge) => sum + edge, 0);
      const norm = (value: number, size: number) => Math.round(1000 * value / size);
      const box = {left: norm(left, width), top: norm(top, height), right: norm(right + 1, width), bottom: norm(bottom + 1, height)};
      const existing = outlines.find(item => {
        const intersection = scanIntersection(item.box, box);
        return intersection / (area(item.box) + area(box) - intersection) > .79;
      });
      if (!existing) outlines.push({box, strength, samples: 1});
      else {
        existing.samples++;
        if (strength > existing.strength + .08) Object.assign(existing, {box, strength});
      }
    }
    // A partially detected spread can include cards with much brighter foil.
    // Test higher thresholds without discarding the edges found in the shadows.
    if (threshold === initialLimit) {
      const layout = outlineLayout(outlines);
      if (layout.complete || layout.boxes.length < 3) return layout;
    }
  }
  return outlineLayout(outlines);
}
