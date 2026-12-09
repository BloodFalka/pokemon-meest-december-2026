import { useId, useRef } from 'react';
import { accountLink, savedCardLink } from '../account/navigation';
import { CollectorNotice } from '../account/CollectorControls';
import { saveCard, useAccount, useCardBusy, useSavedCard } from '../account/store';
import { editionCodes } from '../sets/models';
import { CardThumbnail } from '../viewer/CardThumbnail';
import { cardBackUrl } from '../viewer/cardBack';
import type { WishCard } from './store';

export function Heart({filled = false}: {filled?: boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.8 9.1c0 4.4-8.8 9.3-8.8 9.3s-8.8-4.9-8.8-9.3a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z" />
  </svg>;
}

export function WishButton({card}: {card: WishCard}) {
  const {status} = useAccount();
  const wished = useSavedCard(card.key)?.favorite ?? false;
  const busy = useCardBusy(card.key);
  const label = wished ? 'Прибрати з обраного' : 'Додати в обране';
  const name = [label, card.label, card.variant?.label].filter(Boolean).join(' · ');
  if (status === 'guest') return <a className="wish-button" href={accountLink()} title="Увійти, щоб додати в обране"
    aria-label={'Увійти, щоб додати в обране · ' + card.label}><Heart /></a>;
  return <button type="button" className="wish-button" aria-label={name} aria-pressed={wished} disabled={status !== 'ready' || busy}
    title={label} onClick={() => void saveCard(card, {favorite: !wished})}><Heart filled={wished} /></button>;
}

export function SavedCardDetails({card, hash}: {card: WishCard; hash?: string}) {
  return <a className="saved-card-link" href={savedCardLink(card, hash)}>
    <CardThumbnail photo={card.thumbnail ? {url: card.thumbnail} : undefined} fallback={cardBackUrl(card.lang)}
      width={36} height={50} />
    <span>{card.label}<small>{[card.variant?.label, card.set.toUpperCase(), editionCodes[card.lang]].filter(Boolean).join(' · ')}</small></span>
  </a>;
}

export function Wishlist({hash}: {hash: string}) {
  const {status, cards} = useAccount();
  const favorites = [...cards.values()].filter(entry => entry.favorite);
  const sheet = useRef<HTMLDialogElement>(null);
  const title = useId();
  if (status === 'guest') return <a className="wishlist-launch" href={accountLink()}><Heart />Обране</a>;
  return <>
    <button type="button" className="wishlist-launch" disabled={status !== 'ready'} onClick={() => sheet.current?.showModal()}>
      <Heart />Обране <span>{favorites.length}</span>
    </button>
    <dialog ref={sheet} className="wishlist-dialog" aria-labelledby={title} onClick={event => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    }}>
      <div className="wishlist-content">
        <header><h2 id={title}>Обране</h2>
          <form method="dialog"><button type="submit" aria-label="Закрити обране" autoFocus>×</button></form></header>
        <CollectorNotice />
        {favorites.length ? <ul>{favorites.map(({card}) => <li key={card.key}>
          <SavedCardDetails card={card} hash={hash} />
          <WishButton card={card} />
        </li>)}</ul> : <p>Зберігай карти з каталогу кнопкою з серцем.</p>}
      </div>
    </dialog>
  </>;
}
