import { accountLink } from '../account/navigation';
import { saveCard, useAccount, useCardBusy, useSavedCard } from '../account/store';
import type { WishCard } from './store';

export function Heart({filled = false}: {filled?: boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.8 9.1c0 4.4-8.8 9.3-8.8 9.3s-8.8-4.9-8.8-9.3a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z" />
  </svg>;
}

export function FavoriteButton({wished, name, disabled, showLabel, toggle, className = 'wish-button'}: {
  wished: boolean; name: string; disabled: boolean; showLabel?: boolean; toggle: () => void; className?: string;
}) {
  return <button type="button" className={className} aria-label={name} aria-pressed={wished} disabled={disabled}
    title={wished ? 'Прибрати з обраного' : 'Додати в обране'} onClick={toggle}>
    <Heart filled={wished} />{showLabel && <span>{wished ? 'В обраному' : 'В обране'}</span>}
  </button>;
}

export function WishButton({card, showLabel = false}: {card: WishCard; showLabel?: boolean}) {
  const {status} = useAccount();
  const wished = useSavedCard(card.key)?.favorite ?? false;
  const busy = useCardBusy(card.key);
  const label = wished ? 'Прибрати з обраного' : 'Додати в обране';
  const name = [label, card.label, card.variant?.label].filter(Boolean).join(' · ');
  if (status === 'guest') return <a className="wish-button" href={accountLink()} title="Увійти, щоб додати в обране"
    aria-label={'Увійти, щоб додати в обране · ' + card.label}><Heart />{showLabel && <span>В обране</span>}</a>;
  return <FavoriteButton name={name} wished={wished} showLabel={showLabel} disabled={status !== 'ready' || busy}
    toggle={() => void saveCard(card, {favorite: !wished})} />;
}
