import { ExternalLink } from '../app/Shell';
import { cardPhotos } from '../data/card-photos';
import { collection } from '../data/collection';
import { usePrices } from '../app/currency';
import { cardCount, photoKey } from '../data/format';
import type { Lot, LotRef } from '../data/models';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { OwnerButtons, SetButtons } from './AllocationControls';
import { RarityBadge } from '../app/RarityBadge';
import { cardEntryKey, dateSpan, isPending, paidPendingLabel } from './catalog';
import type { VisibleCard, VisibleLot, VisibleRow } from './catalog';

function MercariLink({lot}: {lot: Lot}) {
  return <ExternalLink href={lot.link}>Оголошення Mercari</ExternalLink>;
}

const lotPhoto = (lot: Lot) => ({url: lot.photo, thumb: lot.photoThumb});

function TitleWithCopies({name, copies, heading = false}: {name: string; copies: number; heading?: boolean}) {
  const title = <>{name}{copies > 1 && <> <span className="copy-count">×{copies}</span></>}</>;
  return heading ? <h2>{title}</h2> : <strong>{title}</strong>;
}

function IncludedCards({cards, label, className, section}: {
  cards: VisibleCard[]; label: string; className: string; section: string;
}) {
  return (
    <details className={className} data-render-key={section}>
      <summary>{label}</summary>
      <ul className="included" tabIndex={0}>
        {cards.map(card => {
          const key = photoKey(card);
          const photo = cardPhotos[key];
          return <li key={key}>
            <div className="included-name">
              {photo && <PhotoTrigger photo={photo} label={'Зображення карти ' + card.name + (card.number ? ' ' + card.number : '')}
                className="thumb-small card-art" />}
              <div>
                <TitleWithCopies name={card.name} copies={card.qty} />
                <div className="included-meta">
                  <span className="card-number">{card.set} {card.number ?? 'без номера'}</span>
                  <RarityBadge rarity={card.rarity} />
                </div>
              </div>
            </div>
            <div className="included-cost">
              <strong>{card.qty} шт.</strong>
            </div>
            <OwnerButtons keys={card.stock} label={card.name} scope={section + key} />
          </li>;
        })}
      </ul>
    </details>
  );
}

function CardLot({id, quantity}: LotRef) {
  const {formatPrice} = usePrices();
  const lot = collection.lots[id];
  return (
    <article className="lot" data-render-key={id}>
      <PhotoTrigger photo={lotPhoto(lot)} label={'Фото Mercari — ' + lot.title} className="lot-art" />
      <div className="lot-copy">
        <h3>{lot.title}</h3>
        <p className={isPending(lot) ? 'status pending' : 'status'}>{lot.day} грудня · {lot.status}</p>
        <p>{cardCount(quantity)} · {formatPrice(lot.unit, {perCard: true})} / карта</p>
        <MercariLink lot={lot} />
        {lot.note && <p>{lot.note}</p>}
      </div>
    </article>
  );
}

function CardStatuses({row}: {row: VisibleRow}) {
  const lots = row.lots.map(({id}) => collection.lots[id]);
  const pending = lots.filter(isPending);
  const unpaid = pending.filter(lot => lot.status === 'Очікує оплати').length;
  const paidPending = pending.filter(lot => lot.status === paidPendingLabel).length;
  const waitingAtWarehouse = lots.every(lot => lot.status === 'Очікується на складі');
  return (
    <div className="lot-actions">
      {pending.length < lots.length && <span className="status">{waitingAtWarehouse ? 'Очікується на складі' : 'Викуплено'}</span>}
      {unpaid > 0 && <span className="status pending">Очікує оплати</span>}
      {paidPending > 0 && <span className="status pending">{paidPendingLabel}</span>}
      {pending.length > unpaid + paidPending && <span className="status pending">У закупівлі</span>}
      {lots.length === 1 && <MercariLink lot={lots[0]} />}
    </div>
  );
}

export function CardEntry({row}: {row: VisibleRow}) {
  const {formatPrice} = usePrices();
  const context = cardEntryKey(row);
  const firstLot = collection.lots[row.lots[0].id];
  const cardPhoto = cardPhotos[photoKey(row)];
  const lotImage = lotPhoto(firstLot);
  const {first, last} = dateSpan(row.lots);
  const date = (first === last ? last : first + '–' + last) + ' грудня';
  const detailLabel = row.lots.length > 1 ? 'Лоти Mercari (' + row.lots.length + ')' : 'Фото й ціна лота';

  return (
    <article className={'entry card-entry' + (row.pending ? ' is-pending' : '')} data-render-key={context}>
      <div className="entry-head">
        <PhotoTrigger photo={cardPhoto ?? lotImage} fallback={cardPhoto ? lotImage : undefined}
          label={cardPhoto ? 'Зображення карти ' + row.name + ' ' + row.number : 'Фото лота Mercari — ' + firstLot.title}
          className={'thumb-main ' + (cardPhoto ? 'card-art' : 'lot-art')} />
        <div className="entry-copy">
          <TitleWithCopies name={row.name} copies={row.quantity} heading />
          <p className="meta">
            <span className="edition">{row.set}</span><span>{row.number ?? 'Без номера'}</span>
            <RarityBadge rarity={row.rarity} />
            {row.variant && row.variant !== row.rarity && <span>{row.variant}</span>}
            <span className="entry-date">{date}</span>
          </p>
          <CardStatuses row={row} />
          <OwnerButtons keys={row.stock} label={row.name} scope={context} breakdown />
        </div>
        <div className="line-cost">
          <strong>{formatPrice(row.amount)}</strong><span className="quantity">{row.quantity} шт.</span>
        </div>
      </div>
      <details className="details-section" data-render-key={context + '|lots'}>
        <summary>{detailLabel}</summary>
        <div className="lot-list">
          {row.lots.map(ref => <CardLot key={ref.id} {...ref} />)}
        </div>
      </details>
    </article>
  );
}

export function LotEntry({id, lot}: {id: string; lot: VisibleLot}) {
  const {formatPrice} = usePrices();
  const pending = isPending(lot);
  const rarities = new Set(lot.cards.map(card => card.rarity));
  const rarity = rarities.size === 1 ? rarities.values().next().value : undefined;
  const context = 'lot|' + id;
  return (
    <article className={'entry lot-entry' + (pending ? ' is-pending' : '')} data-render-key={context}>
      <div className="entry-head">
        <PhotoTrigger photo={lotPhoto(lot)} label={'Фото Mercari — ' + lot.title} className="thumb-main lot-art" />
        <div className="entry-copy">
          <h2>{lot.title}</h2>
          <p className="meta">{rarity && <RarityBadge rarity={rarity} />}<span className="entry-date">{lot.day} грудня</span></p>
          <span className={pending ? 'status pending' : 'status'}>{lot.status}</span>
          <div className="lot-actions"><MercariLink lot={lot} /></div>
          {collection.lots[id].quantity > 1 && <SetButtons ids={[id]} label={lot.title} scope={context} />}
        </div>
        <div className="line-cost">
          <strong>{formatPrice(lot.amount)}</strong><span className="quantity">{lot.quantity} шт.</span>
          <span className="unit">{formatPrice(lot.unit, {perCard: true})} / карта</span>
        </div>
      </div>
      <IncludedCards cards={lot.cards} label="Склад лота" className="details-section" section={context} />
    </article>
  );
}
