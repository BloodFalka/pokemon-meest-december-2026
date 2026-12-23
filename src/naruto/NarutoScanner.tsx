import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { decodeScanPhoto, scanReadingPhoto, scanReadSize } from '../account/scan/photo';
import { scanNarutoPhotos, saveNarutoQuantity } from '../account/store';
import { route } from '../app/navigation';
import { ScannerEmblem } from '../app/ScannerEmblem';
import { finishName } from './catalog';
import type { NarutoScanResult } from './catalog';
import { NarutoRarityBadge } from './NarutoRarities';

interface ScanEntry extends NarutoScanResult {
  preview: string;
  selected: string;
  saved?: boolean;
}

export function NarutoScanner({onClose}: {onClose: () => void}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController>(null);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [working, setWorking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const photos = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = '';
    if (!photos.length || working || adding) return;
    if (photos.length > scanReadSize) {
      setError('Вибери до ' + scanReadSize + ' окремих фото за раз.');
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setWorking(true);
    setError('');
    setEntries([]);
    try {
      const images = await Promise.all(photos.map(async photo => {
        const decoded = await decodeScanPhoto(photo);
        return scanReadingPhoto(decoded, {left: 0, top: 0, right: 1000, bottom: 1000}).jpeg;
      }));
      const {cards} = await scanNarutoPhotos(images, controller.signal);
      setEntries(cards.map((card, index) => ({
        ...card, preview: images[index], selected: card.candidates.length === 1 ? card.candidates[0].id : '',
      })));
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Не вдалося розпізнати фото.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setWorking(false);
      }
    }
  }

  async function add(index: number) {
    const entry = entries[index];
    const selected = entry?.candidates.find(card => card.id === entry.selected);
    if (!selected || entry.saved || adding || working || selected.quantity >= 999) return;
    setAdding(true);
    setError('');
    try {
      const result = await saveNarutoQuantity(selected.id, selected.quantity, selected.quantity + 1);
      setEntries(previous => previous.map((row, rowIndex) => ({
        ...row, saved: row.saved || (index === rowIndex && !result.conflict),
        candidates: row.candidates.map(card => card.id === selected.id ? {...card, quantity: result.quantity} : card),
      })));
      window.dispatchEvent(new Event('naruto-collection-changed'));
      if (result.conflict) setError('Кількість уже змінилась. Перевір і натисни «Додати копію» ще раз.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не вдалося додати карту.');
    } finally {
      setAdding(false);
    }
  }

  return <section className="collection-scanner naruto-scanner" data-view={entries.length ? 'review' : 'start'} aria-labelledby="collection-scan-title">
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => void upload(event)} />
    <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={event => void upload(event)} />
    <header className="scan-header">
      <div className="scan-title"><ScannerEmblem /><h2 id="collection-scan-title">ШІ-сканер Naruto</h2></div>
      <button type="button" className="scan-close" aria-label="Закрити сканер" onClick={onClose} autoFocus>×</button>
    </header>
    <p className="naruto-scan-instruction">Одна карта на фото. Розташуй її так, щоб код був у кадрі. Можна вибрати до {scanReadSize} фото за раз.</p>
    <div className="scan-actions naruto-scan-actions">
      <button className="scan-primary" type="button" disabled={working || adding} onClick={() => camera.current?.click()}>Зняти фото</button>
      <button className="scan-secondary" type="button" disabled={working || adding} onClick={() => gallery.current?.click()}>Вибрати фото</button>
    </div>
    {working && <p className="scan-working" role="status">Розпізнаю коди карт…</p>}
    {error && <p className="scan-error" role="alert">{error}</p>}
    {entries.length > 0 && <ol className="naruto-scan-results">
      {entries.map((entry, index) => {
        const card = entry.candidates.find(item => item.id === entry.selected);
        return <li key={index}>
          {card?.front ? <img src={card.front} alt="" referrerPolicy="no-referrer" /> : <img src={entry.preview} alt={'Фото ' + (index + 1)} />}
          <div>
            <strong>{card ? card.characters.join(' · ') || card.code : entry.code || 'Код не розпізнано'}</strong>
            {card && <p>{card.code} · {card.releaseCode} <NarutoRarityBadge code={card.rarity} /></p>}
            {entry.candidates.length > 1 && <label>Варіант карти
              <select value={entry.selected} disabled={entry.saved || adding} onChange={event => {
                const selected = event.currentTarget.value;
                setEntries(current => current.map((row, rowIndex) => rowIndex === index ? {...row, selected} : row));
              }}>
                <option value="">Обрати варіант</option>
                {entry.candidates.map(item => <option key={item.id} value={item.id}>
                  {item.code} · {item.rarity} · {finishName(item.finish)} · {item.releaseCode}
                </option>)}
              </select>
            </label>}
            {entry.saved ? <p role="status">Копію додано · у колекції {card?.quantity}</p>
              : entry.candidates.length ? <button type="button" className="scan-primary"
                disabled={!card || adding || card.quantity >= 999} onClick={() => void add(index)}>Додати копію</button>
              : <a className="scan-secondary" href={route('naruto', '', entry.code ? {q: entry.code} : {})}>Знайти вручну</a>}
          </div>
        </li>;
      })}
    </ol>}
  </section>;
}
