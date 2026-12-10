import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import type { ScanPoint, ScanQuad } from './cardQuad';

const absoluteUrl = (path: string) => new URL(path, self.location.href).href;
env.wasm.numThreads = 1;
env.wasm.wasmPaths = {wasm: absoluteUrl(wasm), mjs: absoluteUrl(mjs)};

interface DetectorInput {
  data: Float32Array;
  width: number;
  height: number;
  photoWidth: number;
  photoHeight: number;
}

const stride = 4;
const photoOutline: ScanQuad = [{x: 0, y: 0}, {x: 1000, y: 0}, {x: 1000, y: 1000}, {x: 0, y: 1000}];
let session: Promise<InferenceSession> | undefined;

const cross = (a: ScanPoint, b: ScanPoint, p: ScanPoint) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const area = (points: ScanPoint[]) => Math.abs(points.reduce((sum, a, index) => {
  const b = points[(index + 1) % points.length];
  return sum + a.x * b.y - b.x * a.y;
}, 0)) * .5;

function intersection(subject: ScanPoint[], boundary: ScanQuad) {
  let polygon = subject;
  for (const [i, a] of boundary.entries()) {
    if (!polygon.length) break;
    const b = boundary[(i + 1) % 4];
    const next: ScanPoint[] = [];
    let start = polygon[polygon.length - 1];
    let startSide = cross(a, b, start);
    for (const end of polygon) {
      const endSide = cross(a, b, end);
      if ((startSide >= 0) !== (endSide >= 0)) {
        const t = startSide / (startSide - endSide);
        next.push({x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y)});
      }
      if (endSide >= 0) next.push(end);
      start = end;
      startSide = endSide;
    }
    polygon = next;
  }
  return area(polygon);
}

// QuadDet output and corner snapping follow the CardCorpus reference detector.
function decodeCards(output: Float32Array, rows: number, columns: number, photoWidth: number, photoHeight: number) {
  const size = rows * columns;
  const value = (channel: number, at: number) => output[channel * size + at];
  const corners: {point: ScanPoint; score: number}[] = [];
  const centers: number[] = [];
  for (let at = 0; at < size; at++) {
    if (value(0, at) > .20) centers.push(at);
    const score = value(12, at);
    if (score <= .10) continue;
    corners.push({point: {x: (at % columns + .5 + value(13, at)) * stride,
      y: (Math.floor(at / columns) + .5 + value(14, at)) * stride}, score});
  }
  corners.sort((a, b) => b.score - a.score);
  centers.sort((a, b) => value(0, b) - value(0, a) || a - b);
  const candidates: {quad: ScanQuad; area: number; edge: boolean}[] = [];
  const edgeX = 5 * Math.max(photoWidth, photoHeight) / photoWidth;
  const edgeY = 5 * Math.max(photoWidth, photoHeight) / photoHeight;
  for (const at of centers.slice(0, 300)) {
    const cx = (at % columns + .5 + value(1, at)) * stride;
    const cy = (Math.floor(at / columns) + .5 + value(2, at)) * stride;
    if (cx < 0 || cy < 0 || cx > photoWidth || cy > photoHeight) continue;
    const cardSize = Math.exp(Math.max(-4, Math.min(8, value(3, at)))) * stride;
    const radius = (.08 * cardSize) ** 2;
    const quad = [0, 1, 2, 3].map(index => {
      const x = cx + value(4 + 2 * index, at) * cardSize;
      const y = cy + value(5 + 2 * index, at) * cardSize;
      const corner = corners.find(({point}) => (point.x - x) ** 2 + (point.y - y) ** 2 <= radius)?.point;
      return {x: (corner?.x ?? x) * 1000 / photoWidth, y: (corner?.y ?? y) * 1000 / photoHeight};
    }) as ScanQuad;
    if (!quad.every((point, i) => cross(point, quad[(i + 1) % 4], quad[(i + 2) % 4]) > 0)) continue;
    const cardArea = area(quad);
    if (cardArea < 700 || intersection(quad, photoOutline) < cardArea * .79) continue;
    if (candidates.some(other => intersection(quad, other.quad) >= cardArea * .75)) continue;
    const edge = quad.some(point => point.x < edgeX || point.y < edgeY || point.x > 1000 - edgeX || point.y > 1000 - edgeY);
    candidates.push({quad, area: cardArea, edge});
  }
  const interior = candidates.filter(card => !card.edge);
  const sizes = (interior.length ? interior : candidates).map(card => card.area).sort((a, b) => a - b);
  const middle = Math.floor(sizes.length / 2);
  const typical = (sizes[middle] + sizes[Math.floor((sizes.length - 1) / 2)]) / 2;
  return candidates.filter(card => !card.edge || card.area >= typical * .60).map(({quad}) => quad);
}

self.onmessage = async ({data}: MessageEvent<DetectorInput>) => {
  let input: Tensor | undefined;
  try {
    session ??= InferenceSession.create(absoluteUrl(import.meta.env.BASE_URL + 'models/cardcorpus-quad-20261127.onnx'),
      {executionProviders: ['wasm']});
    const detector = await session;
    input = new Tensor('float32', data.data, [1, 3, data.height, data.width]);
    const outputs = await detector.run({photo: input});
    const features = outputs.features;
    try {
      const [, , rows, columns] = features.dims;
      const quads = decodeCards(features.data as Float32Array, rows, columns, data.photoWidth, data.photoHeight);
      self.postMessage(quads);
    } finally {
      features.dispose();
    }
  } catch {
    session = undefined;
    self.postMessage(null);
  } finally {
    input?.dispose();
  }
};
