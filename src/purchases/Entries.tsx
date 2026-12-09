import { Fragment } from 'react';
import { ExternalLink } from '../app/Shell';
import { cardPhotos } from '../data/card-photos';
import { collection } from '../data/collection';
import { usePrices } from '../app/currency';
import { cardCount, photoKey } from '../data/format';
import type { Lot } from '../data/models';
import { allocationKey } from '../distribution/stock';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { OwnerButtons, SetButtons } from './AllocationControls';
import { RarityBadge } from '../app/RarityBadge';
import { cardEntryKey, cardsInSet, dateSpan, isPending, paidPendingLabel } from './catalog';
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
  const {formatPrice} = usePrices();
  const hasPrices = cards.some(card => card.prices);
  return (
    <details className={className} data-render-key={section}>
      <summary>{label}</summary>
      <ul className={hasPrices ? 'included set-included' : 'included'} tabIndex={0}
        aria-label={hasPrices ? 'Карти в наборі з цінами за штуку' : undefined}>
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
              {card.prices && <span>{card.prices.map(price => formatPrice(price, {perCard: true})).join(' + ')} / карта</span>}
            </div>
            <OwnerButtons keys={card.stock} label={card.name} scope={section + key} />
          </li>;
        })}
      </ul>
    </details>
  );
}

function LotPanel({id, lot, quantity, showContents, section}: {
  id: string; lot: VisibleLot; quantity: number; showContents: boolean; section: string;
}) {
  const {formatPrice} = usePrices();
  return (
    <article className="lot" data-render-key={id}>
      <PhotoTrigger photo={lotPhoto(lot)} label={'Фото Mercari — ' + lot.title} className="lot-art" />
      <div className="lot-copy">
        <h3>{lot.title}</h3>
        <p className={isPending(lot) ? 'status pending' : 'status'}>{lot.day} грудня · {lot.status}</p>
        <p>{cardCount(lot.quantity)} · {formatPrice(lot.amount)}</p>
        <MercariLink lot={lot} />
        {quantity !== lot.quantity && <p>У цьому рядку {quantity} шт.</p>}
        {lot.note && <p>{lot.note}</p>}
        {!showContents && collection.lots[id].quantity > 1 && <SetButtons ids={[id]} scope={section} label={lot.title} />}
      </div>
      {showContents && <IncludedCards cards={lot.cards} label="Склад лота" className="lot-cards" section={section} />}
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

export function CardEntry({row, lots}: {row: VisibleRow; lots: Map<string, VisibleLot>}) {
  const {formatPrice} = usePrices();
  const context = cardEntryKey(row);
  const firstLot = collection.lots[row.lots[0].id];
  const cardPhoto = cardPhotos[photoKey(row)];
  const lotImage = lotPhoto(firstLot);
  const setCards = row.grouped ? cardsInSet(row.lots, lots, row.allLots) : null;
  const copies = setCards ? (row.quantity === row.fullQuantity && setCards.every(({qty}) => qty === 2) ? 2 : 1) : row.quantity;
  const {first, last} = dateSpan(row.lots);
  const date = (first === last ? last : first + '–' + last) + ' грудня';
  const variant = row.grouped && row.quantity !== row.fullQuantity
    ? row.quantity + ' із ' + row.fullQuantity + ' карт набору' : row.variant;
  const detailLabel = row.lots.length > 1 ? 'Лоти Mercari (' + row.lots.length + ')'
    : row.grouped ? 'Фото й оголошення Mercari' : 'Фото й склад лота';

  return (
    <article className={'entry' + (row.pending ? ' is-pending' : '') + (row.grouped ? ' is-set' : '')} data-render-key={context}>
      <div className="entry-head">
        <PhotoTrigger photo={cardPhoto ?? lotImage} fallback={cardPhoto ? lotImage : undefined}
          label={cardPhoto ? 'Зображення карти ' + row.name + ' ' + row.number : 'Фото лота Mercari — ' + firstLot.title}
          className={'thumb-main ' + (cardPhoto ? 'card-art' : 'lot-art')} />
        <div className="entry-copy">
          <TitleWithCopies name={row.name} copies={copies} heading />
          <p className="meta">
            <span className="edition">{row.set}</span><span>{row.number ?? 'Без номера'}</span>
            {row.rarity && <RarityBadge rarity={row.rarity} />}
            {variant && variant !== row.rarity && <span>{variant}</span>}
            <span className="entry-date">{date}</span>
          </p>
          <CardStatuses row={row} />
          {row.grouped ? <SetButtons ids={row.allLots.map(({id}) => id)} label={row.name} scope={context} />
            : <OwnerButtons keys={row.lots.map(({id}) => allocationKey(id, row))} label={row.name} scope={context} />}
        </div>
        <div className="line-cost">
          <strong>{formatPrice(row.amount)}</strong><span className="quantity">{row.quantity} шт.</span>
          {row.quantity > 1 && <span className="unit">
            {row.lots.map(({id, quantity}, index) => {
              const lot = collection.lots[id];
              const unit = formatPrice(lot.unit, {perCard: true});
              return <Fragment key={id}>{index > 0 && ' + '}
                <span className={isPending(lot) ? 'pending-price' : undefined}>{row.grouped || quantity === 1 ? unit : quantity + ' × ' + unit}</span>
              </Fragment>;
            })} / карта
          </span>}
        </div>
      </div>
      {setCards && <IncludedCards cards={setCards} label={'Карти в наборі (' + setCards.length + ')'}
        className="details-section" section={context + '|set'} />}
      <details className="details-section" data-render-key={context + '|lots'}>
        <summary>{detailLabel}</summary>
        <div className="lot-list">
          {row.lots.map(({id, quantity}) => {
            const lot = lots.get(id);
            return lot && <LotPanel key={id} id={id} lot={lot} quantity={quantity} showContents={!row.grouped} section={context + '|' + id} />;
          })}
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
