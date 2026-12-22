import { accountLink } from './navigation';
import { clearAccountError, refreshAccount, saveCard, useAccount, useCardBusy, useSavedCard } from './store';
import type { WishCard } from '../wishlist/store';

export function CollectorQuantity({card, compact = false}: {card: WishCard; compact?: boolean}) {
  const {status} = useAccount();
  const quantity = useSavedCard(card.key)?.quantity ?? 0;
  const busy = useCardBusy(card.key);
  if (compact && !quantity) {
    const add = <><span aria-hidden="true">+</span>Додати</>;
    if (status === 'guest') return <a className="collector-add" aria-label={'Увійти, щоб додати копію · ' + card.label}
      href={accountLink()}>{add}</a>;
    return <button type="button" className="collector-add" aria-label={'Додати копію · ' + card.label}
      disabled={status !== 'ready' || busy} onClick={() => void saveCard(card, {delta: 1})}>{add}</button>;
  }
  return <div className="collector-counter" role="group" aria-label={'Копії в колекції · ' + card.label}
    aria-busy={busy || undefined} data-owned={quantity > 0}>
    <button type="button" aria-label={'Прибрати копію · ' + card.label}
      disabled={!quantity || busy || status !== 'ready'} onClick={() => void saveCard(card, {delta: -1})}>−</button>
    <span role="status" aria-label="Кількість копій">{quantity}</span>
    {status === 'guest'
      ? <a aria-label={'Увійти, щоб додати копію · ' + card.label} title="Увійти, щоб додати" href={accountLink()}>+</a>
      : <button type="button" aria-label={'Додати копію · ' + card.label} disabled={status !== 'ready' || busy || quantity >= 9999}
        onClick={() => void saveCard(card, {delta: 1})}>+</button>}
  </div>;
}

export function CollectorNotice() {
  const {status, error} = useAccount();
  if (!error) return null;
  return <div className="collector-notice" role="status">
    <span>{error}</span>
    {status === 'error'
      ? <button type="button" onClick={() => void refreshAccount()}>Повторити</button>
      : <button type="button" onClick={clearAccountError}>Закрити</button>}
  </div>;
}
