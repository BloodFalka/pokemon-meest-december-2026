import type { FormEventHandler, ReactNode } from 'react';
import { useOpenScan } from '../account/scan/ScanDialog';
import { isPlainLinkClick } from './navigation';
import { ScannerEmblem } from './ScannerEmblem';
import '../styles/cards.css';

export interface CardSearchInput {
  value: string;
  placeholder: string;
  change: (value: string) => void;
  submit: FormEventHandler<HTMLFormElement>;
  scanHref: string;
  scanDialog?: boolean;
}

export function CardSearchForm({search}: {search: CardSearchInput}) {
  const openScan = useOpenScan();
  return <form className="card-search-form" role="search" onSubmit={search.submit}>
    <label className="search">
      <span className="visually-hidden">Знайти карту в каталозі</span>
      <span className="search-mark" aria-hidden="true" />
      <input type="search" maxLength={100} placeholder={search.placeholder} enterKeyHint="search"
        autoComplete="off" value={search.value} onChange={event => search.change(event.currentTarget.value)} />
    </label>
    <a className="card-search-scan" href={search.scanHref} aria-label="Сканувати карти з ШІ"
      aria-haspopup={search.scanDialog ? 'dialog' : undefined}
      onClick={event => { if (isPlainLinkClick(event) && openScan()) event.preventDefault(); }}>
      <ScannerEmblem />
      <span>ШІ-сканер</span>
    </a>
  </form>;
}

export function CardSearchHero({id, title, artwork, search}: {
  id: string; title: string; artwork?: ReactNode; search?: CardSearchInput;
}) {
  return <section className="card-search-hero" aria-labelledby={id}>
    <div className="card-search-content">
      <h1 id={id}>{title}</h1>
      {search && <CardSearchForm search={search} />}
    </div>
    {artwork && <div className="card-search-art" aria-hidden="true">{artwork}</div>}
  </section>;
}
