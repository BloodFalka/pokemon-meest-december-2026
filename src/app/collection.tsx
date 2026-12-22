import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { readPublicCollection } from '../account/store';
import type { CollectionEntry } from '../account/store';
import { setCardPhoto } from '../cards/CardTile';
import { useSavedCatalog } from '../cards/SavedCardList';
import { savedCardBaseKey, savedVariant } from '../cards/savedCardFilters';
import { imagesForVariant } from '../data/cardVariants';
import { publicAsset } from '../data/format';
import { cardName, checklistEntry } from '../sets/catalog';
import { editionCodes } from '../sets/models';
import { cardBackUrl } from '../viewer/cardBack';
import { CardThumbnail } from '../viewer/CardThumbnail';
import { useLocationHash } from './navigation';
import { startTheme } from './theme';
import { useLoadMoreOnScroll } from './useInfiniteWindow';
import '../styles/themes.css';
import '../styles/tailwind.css';
import '../styles/style.css';
import '../styles/header.css';
import '../styles/account.css';
import '../styles/card-library.css';

function SharedCards({cards, catalog, focusAt}: {
  cards: CollectionEntry[];
  catalog: ReturnType<typeof useSavedCatalog>;
  focusAt: React.RefObject<number | null>;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const index = focusAt.current;
    if (index === null || index >= cards.length) return;
    focusAt.current = null;
    (list.current?.children.item(index) as HTMLElement | undefined)?.focus();
  }, [cards.length, focusAt]);

  return <ul className="shared-card-list" ref={list} aria-label="Зібрані карти">
    {cards.map(({card, quantity}, index) => {
      const hit = catalog.cards?.get(savedCardBaseKey(card));
      const entry = hit && checklistEntry(hit.card, hit.set);
      const variant = savedVariant(hit, card);
      const artwork = hit && entry && (!card.variant || variant) ? setCardPhoto(entry, hit.set) : undefined;
      const image = artwork && imagesForVariant(artwork, variant)[0];
      return <li className="shared-card" key={card.key} tabIndex={-1}>
        <CardThumbnail photo={image} fallback={cardBackUrl(card.lang)} width={152} height={213} eager={index < 4} />
        <div>
          <h2>{entry ? cardName(entry) : card.label}</h2>
          <p>{[editionCodes[card.lang], card.set, variant?.label ?? card.variant?.label].filter(Boolean).join(' · ')}</p>
          <strong>Копій {quantity}</strong>
        </div>
      </li>;
    })}
  </ul>;
}

type Attempt = {after: string};
type CollectionState = {
  completed: Attempt;
  nickname: string;
  cards: CollectionEntry[];
  next: string | null;
  error?: 'unavailable' | 'request';
};

function Collection({token}: {token: string}) {
  const [attempt, setAttempt] = useState<Attempt>({after: ''});
  const [state, setState] = useState<CollectionState>();
  const focusAt = useRef<number | null>(null);
  const loading = state?.completed !== attempt;
  const catalog = useSavedCatalog(state?.cards ?? []);

  useEffect(() => {
    const controller = new AbortController();
    const empty = {completed: attempt, nickname: '', cards: [], next: null};
    void readPublicCollection(token, attempt.after, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      if (!page) {
        setState({...empty, error: 'unavailable'});
        return;
      }
      setState(previous => ({
        ...page, completed: attempt,
        cards: attempt.after && previous ? [...previous.cards, ...page.cards] : page.cards,
      }));
    }).catch(() => {
      if (!controller.signal.aborted) setState(previous => ({
        ...empty, ...previous, completed: attempt, error: 'request',
      }));
    });
    return () => controller.abort();
  }, [attempt, token]);

  const next = state?.next;
  const loadMore = useCallback(() => {
    if (next) setAttempt(previous => previous === attempt ? {after: next} : previous);
  }, [attempt, next]);
  const marker = useLoadMoreOnScroll(Boolean(next && !loading && !state?.error && !catalog.loading && !catalog.failed), loadMore);

  return <>
    {state?.nickname && <h1>Колекція · {state.nickname}</h1>}
    {state?.cards.length ? <SharedCards cards={state.cards} catalog={catalog} focusAt={focusAt} /> : null}
    {!loading && state?.error === 'unavailable' && <h1>Посилання недоступне або відкликане</h1>}
    {!loading && state?.error === 'request' && <p role="alert">Не вдалося завантажити колекцію.
      {' '}<button className="collection-secondary" type="button" onClick={() => setAttempt({...attempt})}>Повторити</button>
    </p>}
    {!loading && state && !state.error && !state.cards.length && <p>Колекція поки порожня.</p>}
    {loading && <p role="status">Завантажую колекцію…</p>}
    {catalog.failed && <p role="status">Частина зображень недоступна.
      {' '}<button className="collection-secondary" type="button" onClick={catalog.retry}>Повторити</button>
    </p>}
    {next && !state?.error && <button ref={marker} className="card-library-more" type="button" disabled={loading}
      onClick={event => {
        if (!event.detail) focusAt.current = state.cards.length;
        loadMore();
      }}>Показати ще</button>}
  </>;
}

function PublicCollection() {
  const token = useLocationHash().slice(1);
  return <>
    <header className="site-header">
      <div className="shell masthead">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label="One Last Dep · Головна">
          <span className="brand-emblem"><img src={publicAsset('./pokemon-30.svg')} alt="" width="38" height="38" /></span>
          <span className="brand-name" lang="en">One Last Dep</span>
        </a>
      </div>
    </header>
    <main className="shell account-main shared-collection">
      {/^[a-f0-9]{64}$/.test(token) ? <Collection key={token} token={token} />
        : <h1>Посилання недоступне або відкликане</h1>}
    </main>
  </>;
}

startTheme();
createRoot(document.getElementById('root')!).render(<StrictMode><PublicCollection /></StrictMode>);
