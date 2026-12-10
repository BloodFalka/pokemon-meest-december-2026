import type { CardHit } from '../../cards/catalog';
import { normalizeSearch } from '../../data/format';
import { catalogMirrorUrls } from '../../data/service';
import type { ScanCandidate, ScanResult } from './photo';
import { compareScanArtwork } from '../store';

const width = 12;
const height = 16;

function samples(image: ImageBitmap, insets: number[]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true, alpha: false});
  if (!context) return [];
  return insets.map(inset => {
    context.drawImage(image, image.width * inset, image.height * inset,
      image.width * (1 - 2 * inset), image.height * (1 - 2 * inset), 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  });
}

function artworkDistance(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let distance = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const offset = (y * width + x) * 4;
      const light = ((a[offset] - b[offset]) + (a[offset + 1] - b[offset + 1]) + (a[offset + 2] - b[offset + 2])) / 3;
      for (let channel = 0; channel < 3; channel++) distance += Math.abs(a[offset + channel] - b[offset + channel] - light) / 3;
      distance += Math.abs(light) * .4;
    }
  }
  return distance / ((width - 2) * (height - 2));
}

function referenceJpeg(image: ImageBitmap) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 236 / image.width, 340 / image.height);
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) return undefined;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL('image/jpeg', .87);
  return data.length < 78_000 ? data : undefined;
}

async function imageSamples(url: string, insets: number[], signal: AbortSignal, reference = false) {
  try {
    const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(3800)])});
    if (!response.ok) return {pixels: []};
    const blob = await response.blob();
    if (blob.size > 2_000_000) return {pixels: []};
    const image = await createImageBitmap(blob);
    try { return {pixels: samples(image, insets), jpeg: reference ? referenceJpeg(image) : undefined}; }
    finally { image.close(); }
  } catch { return {pixels: []}; }
}

function referenceImage({card}: CardHit) {
  const tcgdex = card.image && card.image + '/low.webp';
  return card.photoThumb || (tcgdex && catalogMirrorUrls(tcgdex)[0]) || card.photo;
}

function cardNumber(number: string) {
  return normalizeSearch(number).replace(/\s+/gu, '').replace(/(^|\/)([a-z]*?)0+(?=\d)/gu, '$1$2');
}

function ambiguousFinish({matchingVariantIds, card}: ScanCandidate) {
  return (matchingVariantIds?.length ?? card.variants?.length ?? 0) > 1;
}

function printedNumber({card, set}: ScanCandidate) {
  const local = cardNumber(card.localId ?? '');
  return cardNumber(card.printedNumber ?? (local && set.official ? local + '/' + set.official : ''));
}

export function hasExactScanPrint(result: ScanResult) {
  if (result.printMatch) return true;
  const [hit] = result.candidates;
  return Boolean(result.exact && hit && result.language === hit.set.lang
    && normalizeSearch(hit.set.id) === result.setCode && result.number.includes('/')
    && printedNumber(hit) === cardNumber(result.number));
}

export function isGemPackScan({card, set}: ScanCandidate) {
  return set.lang === 'zh-cn' && /^\d{4}\/07$/.test(card.printedNumber ?? '');
}

function agreesWithPrint(result: ScanResult, hit: ScanCandidate) {
  const {card, set} = hit;
  const local = cardNumber(card.localId ?? '');
  const printed = printedNumber(hit);
  const number = cardNumber(result.number);
  return result.language === set.lang && !ambiguousFinish(hit)
    && (!result.setCode || normalizeSearch(set.id) === result.setCode)
    && (!number || [local, printed, printed.split('/')[0]].includes(number));
}

export async function rankScanArtwork(result: ScanResult, photo: string, readingPhoto: string, signal: AbortSignal): Promise<ScanResult> {
  if (result.exact || hasExactScanPrint(result) || !result.candidates.length || result.cardMatch && result.candidates.length === 1
    || result.candidates.some(isGemPackScan) || signal.aborted) return result;
  const {pixels: source} = await imageSamples(photo, [0, .06, .12], signal);
  if (!source.length || signal.aborted) return result;
  const scored = await Promise.all(result.candidates.map(async (hit, index) => {
    const url = referenceImage(hit);
    const references = url ? await imageSamples(url, [0, .04], signal, true) : {pixels: [], jpeg: undefined};
    const score = Math.min(...references.pixels.flatMap(reference => source.map(sample => artworkDistance(sample, reference))));
    return {hit, score, index, jpeg: references.jpeg};
  }));
  scored.sort((a, b) => a.score - b.score || a.index - b.index);
  const shortlist = scored.filter((hit): hit is typeof hit & {jpeg: string} => Boolean(hit.jpeg)).slice(0, 7);
  if (!shortlist.length || signal.aborted) return result;
  const comparison = await compareScanArtwork(readingPhoto, shortlist.map(reference => reference.jpeg), signal).catch(() => null);
  if (signal.aborted) return result;
  const chosen = comparison && shortlist[comparison.index];
  if (chosen) {
    const exact = agreesWithPrint(result, chosen.hit);
    return {...result, exact, artworkMatch: exact,
      candidates: [chosen.hit, ...scored.filter(record => record !== chosen).map(record => record.hit)]};
  }
  const [best, runnerUp] = scored;
  if (comparison || !runnerUp || !Number.isFinite(best.score)) return {...result, candidates: scored.map(({hit}) => hit)};
  const exact = agreesWithPrint(result, best.hit) && best.score <= 29
    && Number.isFinite(runnerUp.score) && runnerUp.score - best.score >= 7;
  return {...result, exact, artworkMatch: exact, candidates: scored.map(({hit}) => hit)};
}
