import { useRef, useState } from 'react';
import { accountLink } from '../account/navigation';
import { CollectorNotice } from '../account/CollectorControls';
import { useAccount } from '../account/store';
import { CardLayoutPicker } from '../cards/libraryView';
import { SavedCardList, useSavedCatalog } from '../cards/SavedCardList';
import { Heart } from './WishButton';

export function Wishlist({hash}: {hash: string}) {
  const {status, cards} = useAccount();
  const favorites = [...cards.values()].filter(entry => entry.favorite);
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const catalog = useSavedCatalog(open ? favorites : []);
  if (status === 'guest') return <a className="wishlist-launch" href={accountLink()}><Heart />Обране</a>;
  return <>
    <button type="button" className="wishlist-launch" disabled={status !== 'ready'} onClick={() => {
      sheet.current?.showModal();
      setOpen(true);
    }}>
      <Heart />Обране <span>{favorites.length}</span>
    </button>
    <dialog ref={sheet} className="wishlist-dialog" aria-labelledby="wishlist-title" onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="wishlist-content">
        <header><h2 id="wishlist-title">Обране</h2>
          <form method="dialog"><button type="submit" aria-label="Закрити обране" autoFocus>×</button></form></header>
        <CollectorNotice />
        {open && (favorites.length ? <>
          <div className="wishlist-layout"><CardLayoutPicker /></div>
          <SavedCardList entries={favorites} catalog={catalog} hash={hash} label="Обрані карти" />
        </> : <p className="wishlist-empty">Зберігай карти з каталогу кнопкою з серцем.</p>)}
      </div>
    </dialog>
  </>;
}
