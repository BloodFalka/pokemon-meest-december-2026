import { useRef } from 'react';
import { route } from '../app/navigation';
import { publicAsset } from '../data/format';
import { editionCodes } from '../sets/models';
import { toggleWish, useIsWished, useWishlist } from './store';
import type { WishCard } from './store';

function Heart({filled = false}: {filled?: boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.8 9.1c0 4.4-8.8 9.3-8.8 9.3s-8.8-4.9-8.8-9.3a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z" />
  </svg>;
}

export function WishButton({card}: {card: WishCard}) {
  const wished = useIsWished(card.key);
  const label = wished ? 'Прибрати з бажаного' : 'Додати до бажаного';
  const name = [label, card.label, card.variant?.label].filter(Boolean).join(' · ');
  return <button type="button" className="wish-button" aria-label={name} aria-pressed={wished}
    title={label} onClick={() => toggleWish(card)}><Heart filled={wished} /></button>;
}

export function Wishlist({hash}: {hash: string}) {
  const cards = useWishlist();
  const sheet = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="wishlist-launch" onClick={() => sheet.current?.showModal()}>
      <Heart />Бажане <span>{cards.length}</span>
    </button>
    <dialog ref={sheet} className="wishlist-dialog" aria-labelledby="wishlist-title" onClick={event => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    }}>
      <div className="wishlist-content">
        <header><h2 id="wishlist-title">Список бажаного</h2>
          <form method="dialog"><button type="submit" aria-label="Закрити список бажаного" autoFocus>×</button></form></header>
        {cards.length ? <ul>{cards.map(card => <li key={card.key}>
          <a href={route('sets', hash, {lang: card.lang, set: card.set, q: card.query,
            ...(card.cardId && card.variant ? {card: card.cardId, variant: card.variant.id} : {})})}>
            {card.thumbnail && <img src={publicAsset(card.thumbnail)} width="36" height="50" alt="" loading="lazy" referrerPolicy="no-referrer" />}
            <span>{card.label}<small>{[card.variant?.label, card.set.toUpperCase(), editionCodes[card.lang]].filter(Boolean).join(' · ')}</small></span>
          </a>
          <WishButton card={card} />
        </li>)}</ul> : <p>Додавай карти серцем у сеті або в переглядачі.</p>}
      </div>
    </dialog>
  </>;
}
