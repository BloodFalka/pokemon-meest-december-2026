import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, PointerEvent } from 'react';
import { loadCards } from '../../cards/catalog';
import type { CardHit } from '../../cards/catalog';
import { cardCount, normalizeSearch, publicAsset } from '../../data/format';
import { selectedCardVariant } from '../../data/cardVariants';
import { setCardPhoto } from '../../cards/CardTile';
import { editionCodes } from '../../sets/models';
import { useOpenPhoto } from '../../viewer/PhotoViewer';
import { detectScanCards, readScanCards, saveScanCards, scanSaveRejected } from '../store';
import { decodeScanPhoto, findScanGrid, fitScanFrames, maxScanCards, scanPhotoJpeg, scanPositionPhoto, scanReadingPhoto, scanReadSize } from './photo';
import type { ScanBox, ScanCandidate, ScanResult, ScanSelection } from './photo';
import { hasExactScanPrint, isGemPackScan, rankScanArtwork, scanPrintDifference, scanSourceNumber, verifyRepeatedScanPrints } from './artwork';
import { findCardEdges, scanIntersection, scanReadingOrder } from './cardEdges';
import { quadBounds, quadPoints, straightenScanCard } from './cardQuad';
import type { ScanQuad } from './cardQuad';
import { findCardQuads } from './quadDetector';

interface Entry {
  box: ScanBox;
  quad?: ScanQuad;
  crop: string;
  readingPhoto: string;
  dark: boolean;
  result?: ScanResult;
  selected?: ScanSelection;
  skipped?: boolean;
  failed?: boolean;
  saved?: boolean;
}

interface Draft {
  id: string;
  number: number;
  file: File;
  preview: string;
  thumb: string;
  entries: Entry[];
}

interface ScanRef { id: string; index: number }
interface ReadyEntry { ref: ScanRef; card: ScanSelection }
interface ScanCommit { id: string; entries: ReadyEntry[] }
type ScanFilter = 'all' | 'ready' | 'review' | 'unmatched';

const scanRefKey = ({id, index}: ScanRef) => id + ':' + index;
const scanSelectionKey = ({lang, setId, cardId, variantId}: ScanSelection) => JSON.stringify([lang, setId, cardId, variantId]);

const fullPhoto: ScanBox = {left: 0, top: 0, right: 1000, bottom: 1000};
const scanSamples = [
  'm6a-132-103-4a6e7c0d.webp',
  'm6a-164-103-63ada76f.webp',
  'm6a-139-103-a1809f2b.webp',
];

function selectionKey({card, set}: CardHit) {
  return JSON.stringify([set.lang, set.id, card.id]);
}

function selection({card, set}: CardHit, variantId?: string): ScanSelection {
  return {lang: set.lang, setId: set.id, cardId: card.id, variantId};
}

function scanVariant(hit: ScanCandidate) {
  const preferred = hit.matchingVariantIds?.find(id => id === hit.suggestedVariantId)
    ?? hit.matchingVariantIds?.[0] ?? hit.suggestedVariantId;
  return selectedCardVariant({photos: [], ...hit.card}, preferred);
}

function entryMatch(entry: Entry) {
  return entry.selected ? entry.result?.candidates.find(({set, card}) =>
    set.id === entry.selected?.setId && set.lang === entry.selected.lang && card.id === entry.selected.cardId)
    : entry.result && (entry.result.cardMatch || hasExactScanPrint(entry.result)) ? entry.result.candidates[0] : undefined;
}

function applyResult(entry: Entry, result: ScanResult): Entry {
  const best = result.candidates[0];
  return {...entry, result, skipped: false, failed: false, selected: result.exact && best
    ? selection(best, scanVariant(best)?.id) : undefined};
}

function scanEntry(image: HTMLImageElement, box: ScanBox, position = box, quad?: ScanQuad): Entry {
  const straightened = quad && straightenScanCard(image, quad, box);
  const crop = straightened || image;
  const region = straightened ? fullPhoto : box;
  const {jpeg, dark} = scanReadingPhoto(crop, region);
  return {box: position, quad, crop: scanPhotoJpeg(crop, region, 'crop'), readingPhoto: jpeg, dark};
}

function boxArea(box: ScanBox) {
  return (box.right - box.left) * (box.bottom - box.top);
}

function similarRegion(a: ScanBox, b: ScanBox) {
  const intersection = scanIntersection(a, b);
  return intersection / (boxArea(a) + boxArea(b) - intersection);
}

async function requestPositions(image: HTMLImageElement, signal: AbortSignal, review: boolean, tile?: ScanBox) {
  const {jpeg, restore} = scanPositionPhoto(image, tile);
  const {boxes, card} = await detectScanCards(jpeg, signal, review);
  const restored = boxes.map(restore).filter(box => box.right - box.left >= 20 && box.bottom - box.top >= 20);
  const ratio = image.naturalWidth / image.naturalHeight;
  const widths = restored.filter(box => box.left > 12 && box.right < 988)
    .map(box => box.right - box.left).sort((a, b) => a - b);
  const heights = restored.filter(box => box.top > 12 && box.bottom < 988)
    .map(box => box.bottom - box.top).sort((a, b) => a - b);
  const width = widths[Math.floor(widths.length / 2)] ?? 0;
  const height = heights[Math.floor(heights.length / 2)] ?? 0;
  const positions = restored.filter(box => {
    const edgeX = box.left <= 12 || box.right >= 988;
    const edgeY = box.top <= 12 || box.bottom >= 988;
    const w = box.right - box.left;
    const h = box.bottom - box.top;
    if (edgeX && (w < width * .55 || ratio * w / h < .47)) return false;
    if (edgeY && (h < height * .55 || ratio * w / h > 1.22)) return false;
    return true;
  });
  return {boxes: positions, card: positions.length === 1 ? card : null};
}

async function refineAlbum(image: HTMLImageElement, boxes: ScanBox[], signal: AbortSignal, review: boolean) {
  const photoRatio = image.naturalWidth / image.naturalHeight;
  const wide = photoRatio >= 1.18;
  const cardRatio = (box: ScanBox) => photoRatio * (box.right - box.left) / (box.bottom - box.top);
  const plausible = (box: ScanBox) => cardRatio(box) >= .44 && cardRatio(box) <= 1.10;
  const suspect = boxes.filter(box => !plausible(box)).length;
  if (boxes.length < 3 || boxes.length >= maxScanCards && !suspect || !wide && suspect < 2) return boxes;

  // Overlap the tiles so a card close to the seam can be seen whole in at least one.
  const tiles = wide
    ? [{...fullPhoto, right: 530}, {...fullPhoto, left: 445}]
    : [{...fullPhoto, bottom: 553}, {...fullPhoto, top: 453}];
  const results = await Promise.allSettled(tiles.map(tile => requestPositions(image, signal, review, tile)));
  if (signal.aborted) return boxes;
  const sections = results.map((result, index) => {
    if (result.status !== 'fulfilled') return [];
    const tile = tiles[index];
    return result.value.boxes.map(box => ({
      box,
      clipped: wide ? index === 0 ? box.right > tile.right - 15 : box.left < tile.left + 15
        : index === 0 ? box.bottom > tile.bottom - 15 : box.top < tile.top + 15,
    })).filter(item => plausible(item.box));
  });
  if (sections.some(section => !section.length)) return boxes;
  const refined: ScanBox[] = [];
  for (const {box} of sections.flat().sort((a, b) => Number(a.clipped) - Number(b.clipped))) {
    if (refined.length < maxScanCards && refined.every(other => scanIntersection(box, other) < .55 * Math.min(boxArea(box), boxArea(other)))) {
      refined.push(box);
    }
  }
  if (refined.length < Math.max(2, boxes.length * .60)) return boxes;
  for (const box of boxes.filter(plausible)) {
    if (refined.length >= Math.min(maxScanCards, boxes.length)) break;
    if (refined.every(other => scanIntersection(box, other) < .30 * Math.min(boxArea(box), boxArea(other)))) refined.push(box);
  }
  return scanReadingOrder(refined).flat();
}

function alignWithEdges(boxes: ScanBox[], fitted: ScanBox[], edges: ScanBox[], portrait: boolean) {
  const used = new Set<ScanBox>();
  const anchors = boxes.map(box => {
    const candidate = edges.filter(edge => !used.has(edge) && similarRegion(edge, box) >= .29)
      .sort((a, b) => similarRegion(b, box) - similarRegion(a, box))[0];
    if (candidate) used.add(candidate);
    return candidate;
  });
  const frames = anchors.map((anchor, index) => anchor ?? fitted[index]);
  if (!portrait || boxes.length !== 4 || used.size < 2) return frames;
  const rows = scanReadingOrder(boxes).map(row => row.map(box => boxes.indexOf(box)));
  if (rows.length !== 2 || rows.some(row => row.length !== 2)) return frames;

  // A 2 × 2 binder page gives a second measurement for both axes. Trust it
  // only when the other card in the same row and column has a visible outline.
  const repaired = [...frames];
  for (const [row, indices] of rows.entries()) {
    for (const [column, index] of indices.entries()) {
      const neighbor = anchors[rows[1 - row][column]];
      const peer = anchors[indices[1 - column]];
      const anchor = anchors[index];
      if (!neighbor || !anchor) continue;
      const height = neighbor.bottom - neighbor.top;
      const shortened = anchor.bottom - anchor.top < height * .87;
      const missingTop = peer && anchor.top > peer.top && anchor.top - peer.top < (peer.bottom - peer.top) * .13
        && Math.abs(anchor.bottom - peer.bottom) < (peer.bottom - peer.top) * .07;
      if (!shortened && !missingTop) continue;
      const proposal = {...anchor};
      if (shortened && row === 0) proposal.top = Math.max(0, Math.round(anchor.bottom - height * 1.10));
      if (shortened && row === 1) proposal.bottom = Math.min(1000, Math.round(anchor.top + height));
      if (missingTop) proposal.top = Math.min(proposal.top, peer.top);
      if (similarRegion(proposal, boxes[index]) >= .30) repaired[index] = proposal;
    }
  }
  const full = [...repaired];
  for (const [row, indices] of rows.entries()) {
    for (const [column, index] of indices.entries()) {
      const rowAnchor = indices[1 - column];
      const columnAnchor = rows[1 - row][column];
      if (anchors[index] || !anchors[rowAnchor] || !anchors[columnAnchor]) continue;
      const {left, right} = repaired[columnAnchor];
      const {top, bottom} = repaired[rowAnchor];
      const xPadding = Math.round((right - left) * .025);
      const yPadding = Math.round((bottom - top) * .028);
      const proposal = {left: Math.max(0, left - xPadding), right: Math.min(1000, right + xPadding),
        top: Math.max(0, top - yPadding), bottom: Math.min(1000, bottom + yPadding)};
      if (similarRegion(proposal, boxes[index]) >= .38) full[index] = proposal;
    }
  }
  return full;
}

function entryLabel(entry: Entry) {
  if (entry.skipped) return 'Пропущено';
  if (entry.failed) return 'Не вдалося розпізнати';
  const hit = entryMatch(entry);
  if (hit && (entry.selected || (hit.card.variants?.length ?? 0) > 1)) {
    const variant = entry.selected ? hit.card.variants?.find(item => item.id === entry.selected?.variantId) : scanVariant(hit);
    return [hit.card.englishName || hit.card.name, hit.card.printedNumber ?? hit.card.localId,
      variant?.id === 'holo-gem-pack-stamp' ? 'Holo Gem Pack' : variant?.label].filter(Boolean).join(' · ');
  }
  if (entry.selected) return 'Карту обрано';
  if (!entry.result) return 'Розпізнаємо…';
  const [candidate] = entry.result.candidates;
  if (entry.result.candidates.length === 1) {
    return (candidate.matchingVariantIds?.length ?? candidate.card.variants?.length ?? 0) > 1
      ? 'Обери варіант карти' : 'Підтверди збіг';
  }
  return entry.result.candidates.length ? 'Потрібен вибір' : 'Збігів не знайдено';
}

const selectedClass = (entry: Entry) => entry.selected ? 'selected' : entry.skipped ? 'skipped' : entry.result || entry.failed ? 'review' : 'reading';

function scanError(error: unknown) {
  return error instanceof Error && error.name === 'Error' && !(error instanceof TypeError) ? error.message
    : 'Не вдалося завершити запит. Спробуй ще раз.';
}

async function checkScanTitle(result: ScanResult, dark: boolean, signal: AbortSignal): Promise<ScanResult> {
  if (hasExactScanPrint(result) || result.exact && !dark || !result.name || !result.number || !result.candidates.length || signal.aborted) return result;
  const name = normalizeSearch(result.name);
  const matches = ({card}: CardHit) => [card.name, card.englishName].some(title => title && normalizeSearch(title) === name);
  if (!result.exact && result.candidates.some(matches)) return result;

  // An unreadable collector number can retrieve a completely different card.
  // Find the printed title before comparing the actual artwork.
  const language = result.candidates[0].set.lang;
  const page = await loadCards({query: result.name, language, sort: 'best'}, 0, signal).catch(() => null);
  const candidates = new Map<string, ScanCandidate>(page?.items.filter(matches).map(hit => [selectionKey(hit), hit]));
  for (const candidate of result.candidates.filter(matches)) candidates.set(selectionKey(candidate), candidate);
  if (candidates.size <= (result.exact ? 1 : 0)) return result;
  const shortlist = [...candidates.values()]
    .sort((a, b) => Number(normalizeSearch(b.set.id) === result.setCode) - Number(normalizeSearch(a.set.id) === result.setCode))
    .slice(0, 12);
  return {...result, exact: false, cardMatch: false, candidates: shortlist};
}

export function CollectionScanner({onClose}: {onClose: () => void}) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [filter, setFilter] = useState<ScanFilter>('all');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [added, setAdded] = useState<number>();
  const [commit, setCommit] = useState<ScanCommit>();
  const [drawing, setDrawing] = useState<number | 'new'>();
  const [mark, setMark] = useState<ScanBox>();
  const [manual, setManual] = useState<{ref: ScanRef; queue: ScanRef[]; query: string}>();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const retake = useRef<ScanRef | undefined>(undefined);
  const source = useRef<'camera' | 'gallery'>('camera');
  const operation = useRef<AbortController | undefined>(undefined);
  const drag = useRef<{x: number; y: number} | undefined>(undefined);
  const panel = useRef<HTMLElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const manualForm = useRef<HTMLFormElement>(null);
  const anchors = useRef(new Map<string, HTMLButtonElement>());
  const photoCount = useRef(0);
  const draft = drafts.find(item => item.id === activeId) ?? drafts[0];
  const open = useOpenPhoto();

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (manual) manualForm.current?.scrollIntoView({block: 'nearest'});
  }, [manual?.ref]);

  function begin(label: string) {
    operation.current?.abort();
    const job = new AbortController();
    operation.current = job;
    setError('');
    setWorking(label);
    return job;
  }

  function end(job: AbortController) {
    if (operation.current !== job) return;
    operation.current = undefined;
    setWorking('');
  }

  function updateDraft(id: string, update: (item: Draft) => Draft) {
    setDrafts(current => current.map(item => item.id === id ? update(item) : item));
  }

  function updateEntries(id: string, start: number, update: (entry: Entry, index: number) => Entry, count: number) {
    updateDraft(id, item => ({...item, entries: item.entries.map((entry, index) =>
      index >= start && index < start + count ? update(entry, index - start) : entry)}));
  }

  function selectPhoto(id: string) {
    setActiveId(id);
    setFilter('all');
    setDrawing(undefined);
    setMark(undefined);
    setManual(undefined);
    drag.current = undefined;
  }

  async function readEntries(id: string, entries: Entry[], start: number, signal: AbortSignal, review = false) {
    try {
      const {cards} = await readScanCards(entries.map(entry => entry.readingPhoto), signal, review);
      if (signal.aborted) return;
      const checked = await verifyRepeatedScanPrints(cards, entries, signal);
      const ranked = await Promise.all(checked.map(async (card, index) => {
        const matches = await checkScanTitle(card, entries[index].dark, signal);
        return rankScanArtwork(matches, entries[index].crop, entries[index].readingPhoto, signal);
      }));
      const needsDetail = review ? [] : ranked.flatMap((card, index) => !hasExactScanPrint(card) && !card.cardMatch && !card.exact
        && (!card.number || !card.candidates.length || card.candidates.some(isGemPackScan)) ? [index] : []);
      if (needsDetail.length && !signal.aborted) {
        const detailed = await readScanCards(needsDetail.map(index => entries[index].readingPhoto), signal, true).catch(() => null);
        await Promise.all(detailed?.cards.map(async (card, offset) => {
          const index = needsDetail[offset];
          if (card.exact || card.cardMatch || hasExactScanPrint(card)) { ranked[index] = card; return; }
          const first = ranked[index];
          const candidates = new Map<string, CardHit>();
          for (const hit of [...first.candidates, ...card.candidates]) {
            candidates.set(selectionKey(hit), hit);
          }
          if (candidates.size === first.candidates.length) return;
          const result = card.candidates.length ? {...first, ...card} : first;
          ranked[index] = await rankScanArtwork({...result, candidates: [...candidates.values()].slice(0, 12)}, entries[index].crop, entries[index].readingPhoto, signal);
        }) ?? []);
      }
      if (!signal.aborted) updateEntries(id, start, (entry, index) =>
        ranked[index] ? applyResult(entry, ranked[index]) : {...entry, failed: true}, entries.length);
    } catch (failure) {
      if (!signal.aborted) {
        updateEntries(id, start, entry => ({...entry, failed: true}), entries.length);
        setError(scanError(failure));
      }
    }
  }

  async function detect(image: HTMLImageElement, id: string, signal: AbortSignal, review = false) {
    const quads = review ? null : await findCardQuads(image, signal);
    if (signal.aborted) return;
    let entries: Entry[];
    let card: ScanResult | null = null;
    if (quads) {
      const positions = new Map(quads.slice(0, maxScanCards).map(quad => [quadBounds(quad), quad]));
      entries = scanReadingOrder([...positions.keys()]).flat().map(box => scanEntry(image, box, box, positions.get(box)));
    } else {
      const grid = review ? [] : findScanGrid(image);
      const edges = grid.length ? {boxes: [], complete: false} : findCardEdges(image);
      const local = grid.length ? grid : edges.complete && !review ? edges.boxes : [];
      const detected = local.length ? {boxes: local, card: null} : await requestPositions(image, signal, review);
      if (signal.aborted) return;
      const positions = (local.length ? detected.boxes : await refineAlbum(image, detected.boxes, signal, review)).slice(0, maxScanCards);
      if (signal.aborted) return;
      const frames = local === edges.boxes ? local
        : alignWithEdges(positions, fitScanFrames(image, positions), edges.boxes, image.naturalWidth <= image.naturalHeight);
      entries = frames.map(box => scanEntry(image, box));
      card = detected.card;
    }
    const immediate = card && entries.length === 1 && !entries[0].dark ? applyResult(entries[0], card) : null;
    updateDraft(id, item => ({...item, entries: immediate ? [immediate] : entries}));
    if (!entries.length || immediate) return;
    setWorking('Розпізнаємо карти…');
    const groups = Array.from({length: Math.ceil(entries.length / scanReadSize)}, (_, group) => group * scanReadSize);
    await Promise.all(groups.map(start => readEntries(id, entries.slice(start, start + scanReadSize), start, signal)));
  }

  async function upload(event: ChangeEvent<HTMLInputElement>, kind: 'camera' | 'gallery') {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length || operation.current || commit) return;
    const target = retake.current;
    retake.current = undefined;
    source.current = kind;
    const job = begin('Готуємо фото…');
    try {
      if (target) {
        const previous = drafts.find(item => item.id === target.id)?.entries[target.index];
        if (!previous || previous.saved) return;
        const image = await decodeScanPhoto(files[0]);
        if (job.signal.aborted) return;
        const entry = {...scanEntry(image, fullPhoto, previous.box), quad: previous.quad};
        updateEntries(target.id, target.index, () => entry, 1);
        setWorking('Розпізнаємо карту…');
        await readEntries(target.id, [entry], target.index, job.signal, true);
      } else {
        if (!drafts.length) setAdded(undefined);
        panel.current?.scrollIntoView({block: 'nearest'});
        for (const [index, file] of files.entries()) {
          if (job.signal.aborted) break;
          try {
            setWorking(files.length > 1 ? 'Готуємо фото ' + (index + 1) + ' з ' + files.length + '…' : 'Готуємо фото…');
            const image = await decodeScanPhoto(file);
            if (job.signal.aborted) break;
            const item: Draft = {id: crypto.randomUUID(), number: ++photoCount.current, file,
              preview: scanPhotoJpeg(image), thumb: scanPhotoJpeg(image, fullPhoto, 'thumbnail'), entries: []};
            setDrafts(current => [...current, item]);
            selectPhoto(item.id);
            setWorking('Шукаємо карти на фото…');
            await detect(image, item.id, job.signal);
          } catch (failure) {
            if (!job.signal.aborted) setError(scanError(failure));
          }
        }
      }
    } catch (failure) {
      if (!job.signal.aborted) setError(scanError(failure));
    } finally { end(job); }
  }

  function chooseFile(kind: 'camera' | 'gallery', target?: ScanRef) {
    retake.current = target;
    (kind === 'camera' ? camera : gallery).current?.click();
  }

  async function retryDetection() {
    if (!draft) return;
    const job = begin('Шукаємо карти на фото…');
    try {
      const image = await decodeScanPhoto(draft.file);
      if (!job.signal.aborted) await detect(image, draft.id, job.signal, true);
    }
    catch (failure) { if (!job.signal.aborted) setError(scanError(failure)); }
    finally { end(job); }
  }

  function drawFrame(index: number | 'new') {
    setDrawing(drawing === index ? undefined : index);
    setManual(undefined);
    photo.current?.scrollIntoView({block: 'nearest'});
  }

  async function markCard(box: ScanBox) {
    if (!draft || working || drawing === undefined || drawing === 'new' && draft.entries.length >= maxScanCards) return;
    const index = drawing === 'new' ? draft.entries.length : drawing;
    const job = begin('Розпізнаємо карту…');
    setDrawing(undefined);
    try {
      const image = await decodeScanPhoto(draft.file);
      if (job.signal.aborted) return;
      const entry = scanEntry(image, box);
      if (drawing === 'new') updateDraft(draft.id, item => ({...item, entries: [...item.entries, entry]}));
      else updateEntries(draft.id, index, () => entry, 1);
      await readEntries(draft.id, [entry], index, job.signal);
    } catch (failure) { if (!job.signal.aborted) setError(scanError(failure)); }
    finally { end(job); }
  }

  function photoPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (point: number, start: number, size: number) => Math.max(0, Math.min(1000, Math.round((point - start) * 1000 / size)));
    return {x: ratio(event.clientX, rect.left, rect.width), y: ratio(event.clientY, rect.top, rect.height)};
  }

  function dragBox(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const {x, y} = photoPointer(event);
    const start = drag.current;
    return {left: Math.min(start.x, x), right: Math.max(start.x, x), top: Math.min(start.y, y), bottom: Math.max(start.y, y)};
  }

  function review(ref: ScanRef, queue: ScanRef[] = [], {
    candidates, allVariants = false, variantHit,
  }: {candidates?: ScanCandidate[]; allVariants?: boolean; variantHit?: ScanCandidate} = {}) {
    const {id, index} = ref;
    const item = drafts.find(page => page.id === id);
    const entry = item?.entries[index];
    if (!item || !entry || entry.saved) return;
    if (draft?.id !== id) selectPhoto(id);
    const found = entry.result?.candidates ?? [];
    const hits = variantHit ? [variantHit] : candidates ?? (entry.selected || found.some(isGemPackScan) ? found : found.slice(0, 3));
    const anchor = anchors.current.get(scanRefKey(ref)) ?? panel.current;
    if (!anchor) return;
    if (!hits.length) {
      setManual({ref, queue, query: entry.result?.name || entry.result?.number || ''});
      return;
    }
    setManual(undefined);
    const isSelected = (item: ScanSelection) => item.lang === entry.selected?.lang && item.setId === entry.selected.setId
      && item.cardId === entry.selected.cardId && item.variantId === entry.selected.variantId;
    const fullOptions = hits.flatMap(hit => {
      const item = setCardPhoto({card: hit.card}, hit.set);
      const details = {number: hit.card.printedNumber || hit.card.localId || undefined,
        set: [hit.set.name, hit.set.id.toUpperCase()].filter(Boolean).join(' · '),
        language: editionCodes[hit.set.lang], difference: scanPrintDifference(entry.result, hit)};
      const preferred = scanVariant(hit)?.id;
      const variants = item.variants?.length ? [...item.variants].sort((a, b) =>
        Number(b.id === preferred) - Number(a.id === preferred)) : [undefined];
      return variants.map(variant => {
        const picked = selection(hit, variant?.id);
        return {
          photo: {...item, variants: variant ? [{...variant,
            label: variant.id === 'holo-gem-pack-stamp' ? 'Holo Gem Pack' : variant.label}] : undefined, defaultVariant: variant?.id,
            photos: variant?.photo ? [variant.photo] : item.photos},
          selection: picked,
          details,
          matches: !variant || !hit.matchingVariantIds || hit.matchingVariantIds.includes(variant.id) || isSelected(picked),
        };
      });
    });
    const narrowed = fullOptions.filter(option => option.matches);
    const options = variantHit || allVariants || narrowed.length === 0 ? fullOptions : narrowed;
    const initial = Math.max(0, options.findIndex(option => isSelected(option.selection)));
    const advance = (selected?: ScanSelection) => {
      updateEntries(id, index, current => ({...current, selected, skipped: !selected,
        result: candidates ? {...current.result, candidates, exact: false, cardMatch: false, printMatch: false,
          language: '', setCode: '', number: '', name: ''} : current.result}), 1);
      if (queue.length) requestAnimationFrame(() => review(queue[0], queue.slice(1)));
    };
    const first = options[initial].photo;
    open({...first, card: true, thumbnail: anchor, input: 'keyboard', gallery: {items: options.map(({photo}) => photo), index: initial},
      review: {photo: entry.crop, progress: (drafts.length > 1 ? 'Фото ' + item.number + ' · ' : '')
        + 'Карта ' + (index + 1) + ' з ' + item.entries.length,
        sourceDetails: {number: scanSourceNumber(entry.result), set: entry.result?.setCode?.toUpperCase(),
          language: Object.entries(editionCodes).find(([language]) => language === entry.result?.language)?.[1]},
        matches: options.map(({details}) => details),
        choose: chosen => advance(options[chosen]?.selection), skip: variantHit ? undefined : () => advance(),
        showAll: options.length < fullOptions.length ? () => requestAnimationFrame(() => review(ref, queue, {candidates, allVariants: true})) : undefined,
        search: variantHit ? undefined : () => setManual({ref, queue, query: entry.result?.name || entry.result?.number || ''})}});
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manual || !manual.query.trim()) return;
    const job = begin('Шукаємо в каталозі…');
    try {
      const {items} = await loadCards({query: manual.query.trim(), language: '', sort: 'best'}, 0, job.signal);
      if (job.signal.aborted) return;
      if (items.length) review(manual.ref, manual.queue, {candidates: items});
      else setError('У каталозі немає збігів. Спробуй іншу назву або номер.');
    } catch (failure) { if (!job.signal.aborted) setError(scanError(failure)); }
    finally { end(job); }
  }

  async function retryEntry({id, index}: ScanRef) {
    const entry = drafts.find(item => item.id === id)?.entries[index];
    if (!entry || entry.saved) return;
    const job = begin('Розпізнаємо карту…');
    await readEntries(id, [entry], index, job.signal, true);
    end(job);
  }

  async function save() {
    if (operation.current || !ready.length) return;
    const retrying = new Set(commit?.entries.map(({ref}) => scanRefKey(ref)));
    const remaining = ready.filter(({ref}) => !retrying.has(scanRefKey(ref)));
    const batches = commit ? [commit] : [];
    for (let start = 0; start < remaining.length; start += maxScanCards) {
      batches.push({id: crypto.randomUUID(), entries: remaining.slice(start, start + maxScanCards)});
    }
    const job = begin('Додаємо до колекції…');
    try {
      setManual(current => current && ready.some(({ref}) => scanRefKey(ref) === scanRefKey(current.ref)) ? undefined : current);
      for (const batch of batches) {
        setCommit(batch);
        const count = await saveScanCards(batch.id, batch.entries.map(({card}) => card));
        if (job.signal.aborted) return;
        const saved = new Set(batch.entries.map(({ref}) => scanRefKey(ref)));
        setDrafts(current => current.map(item => ({...item, entries: item.entries.map((entry, index) =>
          saved.has(scanRefKey({id: item.id, index})) ? {...entry, saved: true} : entry)}))
          .filter(item => !item.entries.length || item.entries.some(entry => !entry.saved && !entry.skipped)));
        setAdded(total => (total ?? 0) + count);
        setCommit(undefined);
      }
    } catch (failure) {
      if (!job.signal.aborted) {
        setError(scanError(failure));
        if (scanSaveRejected(failure)) setCommit(undefined);
      }
    } finally { end(job); }
  }

  const entries = draft?.entries ?? [];
  const manualCrop = manual && draft?.id === manual.ref.id ? entries[manual.ref.index]?.crop : undefined;
  const visible = entries.flatMap((entry, index) => entry.saved ? [] : [{entry, index}]);
  const all = drafts.flatMap(item => item.entries.flatMap((entry, index) =>
    entry.saved || entry.skipped ? [] : [{entry, ref: {id: item.id, index}}]));
  const ready = all.flatMap(({entry, ref}) => entry.selected ? [{ref, card: entry.selected}] : []);
  const pending = all.flatMap(({entry, ref}) => (entry.result || entry.failed) && !entry.selected ? [ref] : []);
  const copies = new Map<string, number>();
  for (const {card} of ready) {
    const key = scanSelectionKey(card);
    copies.set(key, (copies.get(key) ?? 0) + 1);
  }
  const filters: {id: ScanFilter; text: string; count: number}[] = [
    {id: 'all', text: 'Усі', count: visible.length},
    {id: 'ready', text: 'Готові', count: visible.filter(({entry}) => entry.selected).length},
    {id: 'review', text: 'На перевірку', count: visible.filter(({entry}) => !entry.selected && !entry.skipped && entry.result?.candidates.length).length},
    {id: 'unmatched', text: 'Без збігу', count: visible.filter(({entry}) => !entry.selected && !entry.skipped
      && (entry.failed || entry.result?.candidates.length === 0)).length},
  ];
  const currentFilter = filters.some(item => item.id === filter && item.count) ? filter : 'all';
  const listed = visible.filter(({entry}) => {
    if (currentFilter === 'all') return true;
    if (entry.skipped) return false;
    if (currentFilter === 'ready') return Boolean(entry.selected);
    if (entry.selected) return false;
    return currentFilter === 'review' ? Boolean(entry.result?.candidates.length) : entry.failed || entry.result?.candidates.length === 0;
  });
  const read = entries.filter(entry => entry.result || entry.failed).length;
  const canEdit = !working && !commit;
  const editing = drawing !== undefined;
  const view = draft ? 'review' : added === undefined ? 'start' : 'done';
  const readProgress = working === 'Розпізнаємо карти…' && entries.length > 0;
  const otherSource = source.current === 'camera' ? 'gallery' : 'camera';

  return <section className="collection-scanner" ref={panel} data-view={view} aria-labelledby="collection-scan-title" tabIndex={-1}>
    <input type="file" ref={camera} accept="image/*" capture="environment" hidden onChange={event => void upload(event, 'camera')} />
    <input type="file" ref={gallery} accept="image/*" multiple hidden onChange={event => void upload(event, 'gallery')} />
    <header className="scan-header">
      <div className="scan-title"><span className="scan-title-icon"><ScanIcon name="scan" /></span>
        <h2 id="collection-scan-title">Додати з фото</h2></div>
      <div className="scan-actions">
        {draft && <button className="scan-secondary scan-change" type="button" disabled={!canEdit} aria-label="Нове фото"
          onClick={() => chooseFile(source.current)}><ScanIcon name={source.current} /><span>Додати фото</span></button>}
        {(draft || added !== undefined) && <button className="scan-close scan-other-source" type="button" disabled={!canEdit}
          aria-label={otherSource === 'camera' ? 'Зняти фото' : 'Вибрати фото'} onClick={() => chooseFile(otherSource)}>
          <ScanIcon name={otherSource} />
        </button>}
        <button type="button" className="scan-close" aria-label="Закрити сканер" onClick={onClose} autoFocus><ScanIcon name="close" /></button>
      </div>
    </header>

    {view === 'start' && <div className="scan-welcome">
      <div className="scan-illustration" aria-hidden="true">
        <span className="scan-orbit" />
        <div className="scan-samples">
          {scanSamples.map(file => <img key={file} src={publicAsset('./photos/thumbs/cards/' + file)} width="128" height="179" alt="" />)}
        </div>
        <div className="scan-target"><i /><i /><i /><i /></div>
        <span className="scan-spark scan-spark-first">✦</span><span className="scan-spark scan-spark-second">✧</span>
        <span className="scan-spark scan-spark-third">✦</span>
      </div>
      <div className="scan-welcome-copy">
        <h3>Від однієї карти до розвороту</h3>
        <p>Зніми до {maxScanCards} карт одним кадром. Після розпізнавання ти зможеш перевірити їх і додати до колекції.</p>
      </div>
    </div>}

    {added !== undefined && !draft && <div className="scan-success" role="status">
      <span className="scan-success-icon"><ScanIcon name="check" /></span>
      <h3>Додано {pickedCount(added)} до колекції</h3>
    </div>}

    {working && <div className="scan-progress" role="status">
      <span className="scan-progress-icon"><ScanIcon name="spark" /></span>
      <div className="scan-progress-copy"><strong>{working}</strong>
        {readProgress && <span>{read} з {entries.length} перевірено</span>}
      </div>
      {readProgress && <progress value={read} max={entries.length} aria-label="Карти, перевірені за каталогом" />}
    </div>}
    {error && <p className="scan-error" role="alert">{error}</p>}

    {drafts.length > 1 && <nav className="scan-photo-queue" aria-label="Фото в черзі">
      {drafts.map(item => {
        const count = item.entries.filter(entry => !entry.saved && !entry.skipped).length;
        return <button className="scan-photo-tab" type="button" key={item.id} disabled={Boolean(working)}
          aria-pressed={item.id === draft?.id} onClick={() => selectPhoto(item.id)}>
          <img src={item.thumb} alt="" decoding="async" />
          <span><strong>Фото {item.number}</strong><small>{cardCount(count)}</small></span>
        </button>;
      })}
    </nav>}

    {draft && <div className="scan-workspace">
      <div className="scan-source">
        <div className="scan-source-tools">
          <h3>{drafts.length > 1 ? 'Фото ' + draft.number : 'Твоє фото'}</h3>
          <div className="scan-actions">
            {editing ? <button className="scan-secondary" type="button" onClick={() => setDrawing(undefined)}>Скасувати</button>
              : entries.length < maxScanCards && <button className="scan-secondary" type="button" disabled={!canEdit}
                onClick={() => drawFrame('new')}><ScanIcon name="plus" />Позначити карту</button>}
          </div>
        </div>
        {editing && <p className="scan-draw-note" role="status">
          {drawing === 'new' ? 'Обведи пропущену карту' : 'Обведи карту ' + (drawing + 1)} від одного кута до протилежного.
        </p>}
        <div className="scan-photo-well">
          <div ref={photo} className="scan-photo" data-drawing={editing} onPointerDown={event => {
            if (!editing || !event.isPrimary) return;
            drag.current = photoPointer(event);
            event.currentTarget.setPointerCapture(event.pointerId);
          }} onPointerMove={event => { if (editing) setMark(dragBox(event)); }} onPointerUp={event => {
            if (!editing || !drag.current) return;
            const box = dragBox(event);
            drag.current = undefined;
            setMark(undefined);
            if (box && box.right - box.left >= 20 && box.bottom - box.top >= 20) void markCard(box);
          }} onPointerCancel={() => { drag.current = undefined; setMark(undefined); }}>
            <img src={draft.preview} alt="Фото карт для розпізнавання" draggable={false} />
            {visible.map(({entry, index}) => <button key={index} type="button" className="scan-box" data-state={selectedClass(entry)}
              data-shape={entry.quad ? 'quad' : undefined}
              data-editing={drawing === index} style={boxStyle(entry.box)} aria-label={'Карта ' + (index + 1) + ' · ' + entryLabel(entry)}
              disabled={!canEdit || editing} onClick={() => review({id: draft.id, index})}>
              {entry.quad && <svg className="scan-quad" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <polygon points={quadPoints(entry.quad, entry.box)} vectorEffect="non-scaling-stroke" />
              </svg>}
              <span>{index + 1}{entry.selected && <ScanIcon name="check" />}</span>
            </button>)}
            {mark && <span className="scan-box scan-mark" style={boxStyle(mark)} aria-hidden="true" />}
            {working === 'Шукаємо карти на фото…' && <span className="scan-beam" aria-hidden="true" />}
          </div>
        </div>
      </div>
      <div className="scan-review" aria-busy={Boolean(working)}>
        <div className="scan-review-heading">
          <h3>{visible.length > 0 ? 'Карти на фото' : working ? 'Шукаємо карти' : 'Карт не знайдено'}</h3>
        </div>
        {visible.length > 0 && <div className="scan-review-counts" role="group" aria-label="Показати карти">
          {filters.filter(item => item.count).map(item => <button type="button" key={item.id}
            disabled={!canEdit || editing} data-tone={item.id} aria-pressed={currentFilter === item.id} onClick={() => setFilter(item.id)}>
            {item.text} <b>{item.count}</b>
          </button>)}
        </div>}
        {!entries.length && !working && <div className="scan-empty">
          <p>Познач карту на фото або повтори пошук.</p>
          <div className="scan-actions">
            <button className="scan-secondary" type="button" disabled={!canEdit || editing} onClick={() => void retryDetection()}>Повторити пошук</button>
            <button className="scan-secondary" type="button" disabled={!canEdit || editing} onClick={() =>
              setDrafts(current => current.filter(item => item.id !== draft.id))}>Прибрати фото</button>
          </div>
        </div>}
        {listed.length > 0 && <ol className="scan-entries">
          {listed.map(({entry, index}) => {
            const ref = {id: draft.id, index};
            const key = scanRefKey(ref);
            const hit = entry.skipped ? undefined : entryMatch(entry);
            const variantHit = hit && (hit.card.variants?.length ?? 0) > 1 ? hit : undefined;
            const quantity = entry.selected ? copies.get(scanSelectionKey(entry.selected)) ?? 0 : 0;
            return <li key={key}>
              <button type="button" className="scan-entry" data-state={selectedClass(entry)} disabled={!canEdit || editing}
                ref={element => { if (element) anchors.current.set(key, element); else anchors.current.delete(key); }}
                onClick={() => review(ref)}>
                <span className="scan-entry-thumb"><img src={entry.crop} alt="" /><span>{index + 1}</span></span>
                <span><small>{entry.selected ? 'Готова до додавання'
                  : variantHit ? 'Запропонований варіант' : entry.result?.name || 'Карта ' + (index + 1)}</small>
                  <strong>{entryLabel(entry)}{quantity > 1 && <span className="scan-quantity" title={quantity + ' однакові у черзі'}> ×{quantity}</span>}</strong></span>
                <span className="scan-entry-state">{entry.selected ? <ScanIcon name="check" /> : !entry.skipped && <ScanIcon name="chevron" />}</span>
              </button>
              {variantHit && <button className="scan-secondary scan-variant-edit" type="button" disabled={!canEdit || editing}
                aria-label={'Змінити варіант карти ' + (index + 1)} onClick={() => review(ref, [], {variantHit})}>Варіант</button>}
            </li>;
          })}
        </ol>}
        {manual && <form ref={manualForm} className="scan-manual" onSubmit={event => void search(event)}>
          <div className="scan-manual-heading">
            {manualCrop && <img src={manualCrop} alt="" />}
            <label htmlFor="scan-manual-query">Пошук карти {manual.ref.index + 1} в каталозі</label>
          </div>
          <div className="scan-actions">
            <input id="scan-manual-query" type="search" value={manual.query} maxLength={100} placeholder="Назва, номер або сет"
              onChange={event => setManual({...manual, query: event.currentTarget.value})} />
            <button className="scan-secondary" disabled={!canEdit || !manual.query.trim()}>Знайти</button>
          </div>
          <div className="scan-actions">
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => drawFrame(manual.ref.index)}>Уточнити рамку</button>
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => chooseFile('camera', manual.ref)}>Перезняти карту</button>
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => void retryEntry(manual.ref)}>Розпізнати ще раз</button>
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => {
              updateEntries(manual.ref.id, manual.ref.index, entry => ({...entry, selected: undefined, skipped: true}), 1);
              setManual(undefined);
              if (manual.queue.length) review(manual.queue[0], manual.queue.slice(1));
            }}>Пропустити</button>
          </div>
        </form>}
      </div>
    </div>}

    {!draft && <footer className="scan-footer scan-intake">
      <button className="scan-primary" type="button" disabled={!canEdit} onClick={() => chooseFile(added === undefined ? 'camera' : source.current)}>
        <ScanIcon name={added === undefined ? 'camera' : source.current} />{added === undefined ? 'Зняти фото' : 'Сканувати наступне фото'}
      </button>
      {added === undefined
        ? <button className="scan-secondary" type="button" disabled={!canEdit} onClick={() => chooseFile('gallery')}><ScanIcon name="gallery" />Вибрати фото</button>
        : <button className="scan-secondary" type="button" disabled={!canEdit} onClick={onClose}>Готово</button>}
    </footer>}
    {draft && (ready.length > 0 || pending.length > 0 || added !== undefined) && <footer className="scan-footer">
      {added !== undefined && <p className="scan-saved-note" role="status">Додано {pickedCount(added)} · Решта в чернетці</p>}
      {pending.length > 0 && <button className={ready.length > 0 ? 'scan-secondary' : 'scan-primary'} type="button" disabled={!canEdit || editing}
        onClick={() => review(pending[0], pending.slice(1))}>Перевірити карти ({pending.length})</button>}
      {ready.length > 0 && <button className="scan-primary" type="button" disabled={Boolean(working) || editing} onClick={() => void save()}>
        <ScanIcon name="check" />{commit && !working ? 'Повторити додавання' : 'Додати ' + pickedCount(ready.length)}
      </button>}
    </footer>}
  </section>;
}

function pickedCount(count: number) {
  return count === 1 ? '1 карту' : cardCount(count);
}

const scanIcons = {
  camera: <><path d="M8 5l1.5-2h5L16 5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /><circle cx="12" cy="12.5" r="3.3" /></>,
  gallery: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m3 17 5-5 4 4 4-6 5 5" /></>,
  scan: <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M12 8v8m-4-4h8" />,
  spark: <path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z" />,
  check: <path d="m5 12 4.5 4.5L19 7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m9 6 6 6-6 6" />,
};

function ScanIcon({name}: {name: keyof typeof scanIcons}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round">{scanIcons[name]}</svg>;
}

function boxStyle(box: ScanBox) {
  return {left: box.left / 10 + '%', top: box.top / 10 + '%',
    width: (box.right - box.left) / 10 + '%', height: (box.bottom - box.top) / 10 + '%'};
}
