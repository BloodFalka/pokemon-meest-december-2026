import { useRef, useState } from 'react';
import { readCollectionExport, readCollectionShare, setCollectionShare } from './store';
import type { CollectionEntry } from './store';

const publicCollectionPage = 'https://bloodfalka.github.io/pokemon-meest-december-2026/collection.html';

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.constructor !== TypeError && error.name === 'Error' ? error.message : fallback;

function csvField(value: string | number) {
  const text = String(value);
  // Keep user-supplied identifiers and labels from being interpreted as formulas.
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function downloadCollection(format: 'csv' | 'json', cards: CollectionEntry[]) {
  const csv = format === 'csv';
  const contents = csv ? '\uFEFF' + [
    'quantity,language,set,card_id,variant_id,poki_key,label',
    ...cards.map(({card, quantity}) =>
      [quantity, card.lang, card.set, card.cardId, card.variant?.id ?? '', card.key, card.label].map(csvField).join(',')),
  ].join('\r\n') + '\r\n' : JSON.stringify({cards}, null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([contents], {type: csv ? 'text/csv;charset=utf-8' : 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'poki-collection.' + format;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function CollectionShare() {
  const dialog = useRef<HTMLDialogElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const [share, setShare] = useState<{token: string | null}>();
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  const link = share?.token
    ? publicCollectionPage + '#' + share.token : '';

  async function updateShare(enabled?: boolean) {
    setSharing(true);
    setShareError('');
    setCopyStatus('');
    try {
      setShare(enabled === undefined ? await readCollectionShare() : await setCollectionShare(enabled));
    } catch (error) {
      setShare(undefined);
      setShareError(errorText(error, 'Не вдалося оновити стан посилання.'));
    } finally {
      setSharing(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus('Посилання скопійовано.');
    } catch {
      linkInput.current?.focus();
      linkInput.current?.select();
      setCopyStatus('Скопіюй виділене посилання вручну.');
    }
  }

  return <>
    <button className="profile-share" type="button" aria-label="Поділитися" title="Поділитися"
      aria-haspopup="dialog" disabled={sharing} onClick={() => {
        setShare(undefined);
        dialog.current?.showModal();
        void updateShare();
      }}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
        <circle cx="6" cy="12" r="2.7" /><circle cx="18" cy="5" r="2.7" /><circle cx="18" cy="19" r="2.7" />
        <path d="m8.4 10.6 7.2-4.2m-7.2 7 7.2 4.2" />
      </svg>
    </button>
    <dialog ref={dialog} className="avatar-dialog collection-share-dialog" aria-labelledby="collection-share-title">
      <h2 id="collection-share-title">Поділитися колекцією</h2>
      <p>Кожен, хто має посилання, зможе переглядати твій нікнейм, карти та кількість копій без входу.</p>
      {sharing && <p role="status">Зачекай…</p>}
      {shareError && <p role="alert" className="account-error">{shareError}</p>}
      {link && <label>Публічне посилання<input ref={linkInput} value={link} readOnly
        onFocus={event => event.currentTarget.select()} /></label>}
      {copyStatus && <p role="status">{copyStatus}</p>}
      <div className="collection-share-buttons">
        {share && (link ? <>
          <button className="account-primary" type="button" disabled={sharing} onClick={() => void copyLink()}>Скопіювати</button>
          <button className="collection-secondary" type="button" disabled={sharing}
            onClick={() => void updateShare(false)}>Відкликати</button>
        </> : <button className="account-primary" type="button" disabled={sharing}
          onClick={() => void updateShare(true)}>Увімкнути посилання</button>)}
        {shareError && <button className="collection-secondary" type="button"
          onClick={() => void updateShare()}>Повторити</button>}
        <button className="collection-secondary" type="button" autoFocus onClick={() => dialog.current?.close()}>Закрити</button>
      </div>
    </dialog>
  </>;
}

const exportFormats = [
  {format: 'csv', label: 'CSV', icon: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9'},
  {format: 'json', label: 'JSON', icon: 'M9 4H7a2 2 0 0 0-2 2v3a3 3 0 0 1-3 3 3 3 0 0 1 3 3v3a2 2 0 0 0 2 2h2m6-16h2a2 2 0 0 1 2 2v3a3 3 0 0 0 3 3 3 3 0 0 0-3 3v3a2 2 0 0 1-2 2h-2'},
] as const;

export function CollectionExport() {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  async function exportFile(format: 'csv' | 'json') {
    setExporting(true);
    setExportError('');
    try {
      const {cards} = await readCollectionExport();
      downloadCollection(format, cards);
    } catch (error) {
      setExportError(errorText(error, 'Не вдалося експортувати колекцію.'));
    } finally {
      setExporting(false);
    }
  }

  return <section className="collection-export" aria-labelledby="collection-export-title" aria-busy={exporting}>
    <h2 id="collection-export-title">Експорт колекції</h2>
    <div className="collection-export-buttons">
      {exportFormats.map(({format, label, icon}) => <button className="collection-secondary" type="button" key={format}
        aria-label={'Завантажити ' + label} disabled={exporting} onClick={() => void exportFile(format)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
        {label}
      </button>)}
    </div>
    {exportError && <p role="alert" className="account-error">{exportError}</p>}
  </section>;
}
