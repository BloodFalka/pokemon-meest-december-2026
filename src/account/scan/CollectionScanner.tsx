import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, PointerEvent } from 'react';
import { loadCards } from '../../cards/catalog';
import type { CardHit } from '../../cards/catalog';
import { imagesForVariant, selectedCardVariant } from '../../data/cardVariants';
import { setCardPhoto } from '../../sets/SetCards';
import { editionCodes } from '../../sets/models';
import { useOpenPhoto } from '../../viewer/PhotoViewer';
import { detectScanCards, readScanCards, saveScanCards, scanSaveRejected } from '../store';
import { decodeScanPhoto, findScanGrid, maxScanCards, scanPhotoJpeg, scanReadSize } from './photo';
import type { ScanBox, ScanResult, ScanSelection } from './photo';
import { rankScanArtwork } from './artwork';

interface Entry {
  box: ScanBox;
  crop: string;
  readingPhoto: string;
  result?: ScanResult;
  selected?: ScanSelection;
  skipped?: boolean;
  failed?: boolean;
}

interface Draft {
  id: string;
  image: HTMLImageElement;
  preview: string;
  entries: Entry[];
}

const fullPhoto: ScanBox = {left: 0, top: 0, right: 1000, bottom: 1000};

function selectionKey({card, set}: CardHit) {
  return JSON.stringify([set.lang, set.id, card.id]);
}

function selection({card, set}: CardHit, variantId?: string): ScanSelection {
  return {lang: set.lang, setId: set.id, cardId: card.id, variantId};
}

function applyResult(entry: Entry, result: ScanResult): Entry {
  const best = result.candidates[0];
  return {...entry, result, skipped: false, failed: false, selected: result.exact && best
    ? selection(best, selectedCardVariant({photos: [], ...best.card})?.id) : undefined};
}

function scanEntry(image: HTMLImageElement, box: ScanBox, position = box): Entry {
  return {box: position, crop: scanPhotoJpeg(image, box), readingPhoto: scanPhotoJpeg(image, box, 'read')};
}

function overlap(first: ScanBox, second: ScanBox) {
  const width = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
  const height = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
  return width * height > .5 * Math.min((first.right - first.left) * (first.bottom - first.top),
    (second.right - second.left) * (second.bottom - second.top));
}

async function checkSpread(image: HTMLImageElement, boxes: ScanBox[], signal: AbortSignal) {
  if (boxes.length < 12 || boxes.length >= maxScanCards || image.naturalWidth / image.naturalHeight < 1.3) return boxes;
  const split = [500, 480, 520, 460, 540].find(x => boxes.every(({left, right}) => right <= x + 10 || left >= x - 10));
  if (split === undefined) return boxes;
  const halves = [{left: 0, top: 0, right: split, bottom: 1000}, {left: split, top: 0, right: 1000, bottom: 1000}];
  const results = await Promise.allSettled(halves.map(half => detectScanCards(scanPhotoJpeg(image, half, 'overview'), signal)));
  const refined = results.flatMap((result, index) => {
    if (result.status !== 'fulfilled') return [];
    const half = halves[index];
    const toPhoto = (value: number) => Math.round(half.left + value * (half.right - half.left) / 1000);
    return result.value.boxes.map(box => ({...box, left: toPhoto(box.left), right: toPhoto(box.right)}));
  });
  const merged = [...boxes];
  for (const box of refined) {
    const match = merged.findIndex(existing => overlap(existing, box));
    if (match >= 0) merged[match] = box;
    else if (merged.length < maxScanCards) merged.push(box);
  }
  return merged.sort((a, b) => {
    const page = (box: ScanBox) => (box.left + box.right) / 2 >= split ? 1 : 0;
    const rowOffset = (a.top + a.bottom - b.top - b.bottom) / 2;
    const sameRow = Math.abs(rowOffset) < Math.min(a.bottom - a.top, b.bottom - b.top) * .35;
    return page(a) - page(b) || (sameRow ? a.left - b.left : rowOffset);
  });
}

function entryLabel(entry: Entry) {
  if (entry.selected) {
    const hit = entry.result?.candidates.find(({set, card}) =>
      set.id === entry.selected?.setId && set.lang === entry.selected.lang && card.id === entry.selected.cardId);
    if (hit) {
      const variant = hit.card.variants?.find(item => item.id === entry.selected?.variantId);
      return [hit.card.englishName || hit.card.name, hit.card.printedNumber ?? hit.card.localId, variant?.label].filter(Boolean).join(' · ');
    }
    return 'Карту обрано';
  }
  if (entry.skipped) return 'Пропущено';
  if (entry.failed) return 'Не вдалося розпізнати';
  if (!entry.result) return 'Розпізнаємо…';
  return entry.result.candidates.length ? 'Потрібен вибір' : 'Збігів не знайдено';
}

const selectedClass = (entry: Entry) => entry.selected ? 'selected' : entry.skipped ? 'skipped' : 'review';

function scanError(error: unknown) {
  return error instanceof Error && error.name === 'Error' && !(error instanceof TypeError) ? error.message
    : 'Не вдалося завершити запит. Спробуй ще раз.';
}

export function CollectionScanner({onClose}: {onClose: () => void}) {
  const [draft, setDraft] = useState<Draft>();
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [added, setAdded] = useState<number>();
  const [commit, setCommit] = useState<ScanSelection[]>();
  const [drawing, setDrawing] = useState(false);
  const [mark, setMark] = useState<ScanBox>();
  const [manual, setManual] = useState<{index: number; queue: number[]; query: string}>();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const retake = useRef<number | undefined>(undefined);
  const source = useRef<'camera' | 'gallery'>('camera');
  const operation = useRef<AbortController | undefined>(undefined);
  const drag = useRef<{x: number; y: number} | undefined>(undefined);
  const panel = useRef<HTMLElement>(null);
  const anchors = useRef(new Map<number, HTMLButtonElement>());
  const open = useOpenPhoto();

  useEffect(() => () => operation.current?.abort(), []);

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

  function updateEntries(id: string, start: number, update: (entry: Entry, index: number) => Entry, count: number) {
    setDraft(current => current?.id === id ? {...current, entries: current.entries.map((entry, index) =>
      index >= start && index < start + count ? update(entry, index - start) : entry)} : current);
  }

  async function readEntries(id: string, entries: Entry[], start: number, signal: AbortSignal, review = false) {
    try {
      const {cards} = await readScanCards(entries.map(entry => entry.readingPhoto), signal, review);
      if (signal.aborted) return;
      const ranked = await Promise.all(cards.map((card, index) => rankScanArtwork(card, entries[index].crop, entries[index].readingPhoto, signal)));
      const needsDetail = review ? [] : ranked.flatMap((card, index) => !card.exact && (!card.number || !card.candidates.length) ? [index] : []);
      if (needsDetail.length && !signal.aborted) {
        const detailed = await readScanCards(needsDetail.map(index => entries[index].readingPhoto), signal, true).catch(() => null);
        await Promise.all(detailed?.cards.map(async (card, offset) => {
          const index = needsDetail[offset];
          if (card.exact) { ranked[index] = card; return; }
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

  async function detect(image: HTMLImageElement, id: string, preview: string, signal: AbortSignal, review = false) {
    const grid = review ? [] : findScanGrid(image);
    const {boxes, card} = grid.length ? {boxes: grid, card: null} : await detectScanCards(preview, signal, review);
    if (signal.aborted) return;
    const positions = grid.length ? boxes : await checkSpread(image, boxes, signal);
    if (signal.aborted) return;
    const entries = positions.slice(0, maxScanCards).map(box => scanEntry(image, box));
    setDraft({id, image, preview, entries: card && entries.length === 1 ? [applyResult(entries[0], card)] : entries});
    if (!entries.length || card && entries.length === 1) return;
    setWorking('Розпізнаємо карти…');
    const groups = Array.from({length: Math.ceil(entries.length / scanReadSize)}, (_, group) => group * scanReadSize);
    await Promise.all(groups.map(start => readEntries(id, entries.slice(start, start + scanReadSize), start, signal)));
  }

  async function upload(event: ChangeEvent<HTMLInputElement>, kind: 'camera' | 'gallery') {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || working || commit) return;
    const index = retake.current;
    retake.current = undefined;
    source.current = kind;
    const job = begin('Готуємо фото…');
    try {
      const image = await decodeScanPhoto(file);
      if (job.signal.aborted) return;
      if (draft && index !== undefined && draft.entries[index]) {
        const entry = scanEntry(image, fullPhoto, draft.entries[index].box);
        updateEntries(draft.id, index, () => entry, 1);
        setWorking('Розпізнаємо карту…');
        await readEntries(draft.id, [entry], index, job.signal, true);
      } else {
        const preview = scanPhotoJpeg(image);
        const id = crypto.randomUUID();
        setAdded(undefined);
        setDraft({id, image, preview, entries: []});
        setDrawing(false);
        setManual(undefined);
        setWorking('Шукаємо карти на фото…');
        panel.current?.scrollIntoView({block: 'nearest'});
        await detect(image, id, preview, job.signal);
      }
    } catch (failure) {
      if (!job.signal.aborted) setError(scanError(failure));
    } finally { end(job); }
  }

  function chooseFile(kind: 'camera' | 'gallery', index?: number) {
    retake.current = index;
    (kind === 'camera' ? camera : gallery).current?.click();
  }

  async function retryDetection() {
    if (!draft) return;
    const job = begin('Шукаємо карти на фото…');
    try { await detect(draft.image, draft.id, draft.preview, job.signal, true); }
    catch (failure) { if (!job.signal.aborted) setError(scanError(failure)); }
    finally { end(job); }
  }

  async function markCard(box: ScanBox) {
    if (!draft || working || draft.entries.length >= maxScanCards) return;
    const job = begin('Розпізнаємо карту…');
    setDrawing(false);
    try {
      const entry = scanEntry(draft.image, box);
      setDraft({...draft, entries: [...draft.entries, entry]});
      await readEntries(draft.id, [entry], draft.entries.length, job.signal);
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

  function review(index: number, queue: number[] = [], candidates?: CardHit[]) {
    if (!draft) return;
    const entry = draft.entries[index];
    const hits = candidates ?? (entry.selected ? entry.result?.candidates : entry.result?.candidates.slice(0, 3)) ?? [];
    const anchor = anchors.current.get(index);
    if (!anchor) return;
    if (!hits.length) {
      setManual({index, queue, query: entry.result?.number || entry.result?.name || ''});
      return;
    }
    setManual(undefined);
    const options = hits.flatMap(hit => {
      const item = setCardPhoto({card: hit.card}, hit.set);
      const meta = [hit.set.name, hit.set.id.toUpperCase(), editionCodes[hit.set.lang]].filter(Boolean).join(' · ');
      const variants = item.variants?.length ? item.variants : [undefined];
      return variants.map(variant => ({
        photo: {...item, variants: variant ? [variant] : undefined, defaultVariant: variant?.id,
          photos: imagesForVariant(item, variant)},
        selection: selection(hit, variant?.id),
        meta: [meta, variant?.label].filter(Boolean).join(' · '),
      }));
    });
    const initial = Math.max(0, options.findIndex(({selection: item}) => entry.selected && item.lang === entry.selected.lang
      && item.setId === entry.selected.setId && item.cardId === entry.selected.cardId && item.variantId === entry.selected.variantId));
    const advance = (selected?: ScanSelection) => {
      updateEntries(draft.id, index, current => ({...current, selected, skipped: !selected,
        result: candidates ? {...current.result, candidates, exact: false, language: '', setCode: '', number: '', name: ''} : current.result}), 1);
      if (queue.length) requestAnimationFrame(() => review(queue[0], queue.slice(1)));
    };
    const first = options[initial].photo;
    open({...first, card: true, thumbnail: anchor, input: 'keyboard', gallery: {items: options.map(({photo}) => photo), index: initial},
      review: {photo: entry.crop, progress: 'Карта ' + (index + 1) + ' з ' + draft.entries.length, labels: options.map(option => option.meta),
        choose: chosen => advance(options[chosen]?.selection), skip: () => advance(),
        search: () => setManual({index, queue, query: entry.result?.number || entry.result?.name || ''})}});
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manual || !manual.query.trim()) return;
    const job = begin('Шукаємо в каталозі…');
    try {
      const {items} = await loadCards({query: manual.query.trim(), language: '', sort: 'best'}, 0, job.signal);
      if (job.signal.aborted) return;
      if (items.length) review(manual.index, manual.queue, items);
      else setError('У каталозі немає збігів. Спробуй іншу назву або номер.');
    } catch (failure) { if (!job.signal.aborted) setError(scanError(failure)); }
    finally { end(job); }
  }

  async function retryEntry(index: number) {
    if (!draft) return;
    const job = begin('Розпізнаємо карту…');
    await readEntries(draft.id, [draft.entries[index]], index, job.signal, true);
    end(job);
  }

  async function save() {
    if (!draft || working) return;
    const cards = commit ?? draft.entries.flatMap(entry => entry.selected ? [entry.selected] : []);
    if (!cards.length) return;
    const job = begin('Додаємо до колекції…');
    setCommit(cards);
    try {
      const count = await saveScanCards(draft.id, cards);
      if (job.signal.aborted) return;
      setAdded(count);
      setDraft(undefined);
      setManual(undefined);
      setCommit(undefined);
      panel.current?.scrollIntoView({block: 'nearest'});
    } catch (failure) {
      if (!job.signal.aborted) {
        setError(scanError(failure));
        if (scanSaveRejected(failure)) setCommit(undefined);
      }
    } finally { end(job); }
  }

  const entries = draft?.entries ?? [];
  const ready = entries.filter(entry => entry.selected).length;
  const pending = entries.flatMap((entry, index) => entry.result?.candidates.length && !entry.selected && !entry.skipped ? [index] : []);
  const unread = entries.filter(entry => !entry.skipped && (entry.failed || entry.result && !entry.result.candidates.length)).length;
  const canEdit = !working && !commit;

  return <section className="collection-scanner" ref={panel} aria-labelledby="collection-scan-title" aria-busy={Boolean(working)}>
    <input type="file" ref={camera} accept="image/*" capture="environment" hidden onChange={event => void upload(event, 'camera')} />
    <input type="file" ref={gallery} accept="image/*" hidden onChange={event => void upload(event, 'gallery')} />
    <header className="scan-header">
      <button type="button" className="scan-close" aria-label="Закрити сканер" onClick={onClose} autoFocus>×</button>
      <div><h2 id="collection-scan-title">Додати з фото</h2>
        {added !== undefined ? <p role="status">Додано {added} до колекції</p>
          : !draft && <p>Від однієї карти до цілого розвороту · до 18 карт</p>}</div>
      <div className="scan-actions">
        <button className="scan-primary" type="button" disabled={!canEdit} onClick={() => chooseFile(added ? source.current : 'camera')}>
          {added !== undefined ? 'Сканувати наступне фото' : draft ? 'Нове фото' : 'Зняти фото'}
        </button>
        <button className="scan-secondary" type="button" disabled={!canEdit} onClick={() => chooseFile('gallery')}>Вибрати фото</button>
      </div>
    </header>
    {draft && <div className="scan-workspace">
      <div className="scan-source">
        <div className="scan-photo" data-drawing={drawing} onPointerDown={event => {
          if (!drawing || !event.isPrimary) return;
          drag.current = photoPointer(event);
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={event => { if (drawing) setMark(dragBox(event)); }} onPointerUp={event => {
          if (!drawing || !drag.current) return;
          const box = dragBox(event);
          drag.current = undefined;
          setMark(undefined);
          if (box && box.right - box.left >= 20 && box.bottom - box.top >= 20) void markCard(box);
        }} onPointerCancel={() => { drag.current = undefined; setMark(undefined); }}>
          <img src={draft.preview} alt="Фото карт для розпізнавання" draggable={false} />
          {entries.map((entry, index) => <span key={index} className="scan-box" data-state={selectedClass(entry)} style={boxStyle(entry.box)}
            aria-hidden="true"><span>{index + 1}</span></span>)}
          {mark && <span className="scan-box scan-mark" style={boxStyle(mark)} aria-hidden="true" />}
        </div>
        <div className="scan-actions">
          {entries.length < maxScanCards && <button className="scan-secondary" type="button" disabled={!canEdit}
            aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>{drawing ? 'Скасувати виділення' : 'Позначити карту'}</button>}
          {!entries.length && <button className="scan-secondary" type="button" disabled={!canEdit}
            onClick={() => void retryDetection()}>Повторити пошук</button>}
        </div>
        {drawing && <p className="scan-hint">Обведи карту на фото від одного кута до протилежного.</p>}
      </div>
      <div className="scan-review">
        <h3>{entries.length ? 'Перевір карти' : working ? 'Шукаємо карти' : 'Карт не знайдено'}</h3>
        {entries.length > 0 && <p className="scan-hint" role="status">
          {entries.length} на фото · {ready} готові{pending.length > 0 && ' · ' + pending.length + ' потребують вибору'}
          {unread > 0 && ' · ' + unread + ' без збігу'}
        </p>}
        {pending.length > 0 && <button className="scan-secondary" type="button" disabled={!canEdit}
          onClick={() => review(pending[0], pending.slice(1))}>Перевірити сумнівні ({pending.length})</button>}
        {entries.length > 0 && <ol className="scan-entries">
          {entries.map((entry, index) => <li key={index}>
            <button type="button" className="scan-entry" data-state={selectedClass(entry)} disabled={!canEdit}
              ref={element => { if (element) anchors.current.set(index, element); else anchors.current.delete(index); }}
              onClick={() => review(index)}>
              <img src={entry.crop} alt="" />
              <span><small>Карта {index + 1}{entry.result?.artworkMatch && ' · збіг за ілюстрацією'}</small><strong>{entryLabel(entry)}</strong></span>
              {entry.selected && <span className="scan-check" aria-label="Готова до додавання">✓</span>}
            </button>
          </li>)}
        </ol>}
        {manual && <form className="scan-manual" onSubmit={event => void search(event)}>
          <label htmlFor="scan-manual-query">Пошук карти {manual.index + 1} в каталозі</label>
          <div className="scan-actions">
            <input id="scan-manual-query" type="search" value={manual.query} maxLength={100} placeholder="Назва, номер або сет"
              onChange={event => setManual({...manual, query: event.currentTarget.value})} />
            <button className="scan-secondary" disabled={!canEdit || !manual.query.trim()}>Знайти</button>
          </div>
          <div className="scan-actions">
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => chooseFile('camera', manual.index)}>Перезняти карту</button>
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => void retryEntry(manual.index)}>Розпізнати ще раз</button>
            <button type="button" className="scan-secondary" disabled={!canEdit} onClick={() => {
              updateEntries(draft.id, manual.index, entry => ({...entry, selected: undefined, skipped: true}), 1);
              setManual(undefined);
              if (manual.queue.length) review(manual.queue[0], manual.queue.slice(1));
            }}>Пропустити</button>
          </div>
        </form>}
      </div>
    </div>}
    {working && <p className="scan-working" role="status">{working}</p>}
    {error && <p className="scan-error" role="alert">{error}</p>}
    {draft && ready > 0 && <footer className="scan-footer">
      <button className="scan-primary" type="button" disabled={Boolean(working)} onClick={() => void save()}>
        {commit && !working ? 'Повторити додавання' : 'Додати ' + ready + (ready === 1 ? ' карту' : ready < 5 ? ' карти' : ' карт')}
      </button>
    </footer>}
  </section>;
}

function boxStyle(box: ScanBox) {
  return {left: box.left / 10 + '%', top: box.top / 10 + '%',
    width: (box.right - box.left) / 10 + '%', height: (box.bottom - box.top) / 10 + '%'};
}
