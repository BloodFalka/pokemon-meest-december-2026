import { useState } from 'react';
import { route } from '../app/navigation';
import { publicAsset } from '../data/format';
import { mirroredCatalogImage } from '../data/service';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { cardName, cardNumber, dateLabel, fold, imageVariant, localCards, setLogo, setName } from './catalog';
import { languageLabels } from './models';
import type { CatalogSet, ChecklistEntry, SetDetail, SetOwner } from './models';

export function SetArt({src, fallback, imageClass, codeClass, lazy = true}: {
  src: string; fallback: string; imageClass?: string; codeClass: string; lazy?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = [mirroredCatalogImage(src), src].find(candidate => candidate && !failed.includes(candidate));
  return image ? <img src={image} className={imageClass} alt="" decoding="async"
    loading={lazy ? 'lazy' : undefined} onError={() => setFailed(previous => [...previous, image])} />
    : <span className={codeClass}>{fallback}</span>;
}

export function SetTile({set, owned, chinese, hash}: {set: CatalogSet; owned: number; chinese: boolean; hash: string}) {
  const logo = setLogo(set);
  const sample = Array.from(localCards(set)?.values() ?? []).find(card => card.photo)?.photo;
  const art = logo || publicAsset(sample?.thumb ?? sample?.url ?? '');
  const tint = set.id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  const title = setName(set);
  const original = set.originalName ?? set.name;
  const total = set.cardCount?.total;
  const metadata = [set.id, dateLabel(set.releaseDate), total ? 'Карт: ' + total : '', chinese ? languageLabels[set.lang] : ''];
  return (
    <a className="set-tile" href={route('sets', hash, {lang: set.lang, set: set.id})}>
      <div className="set-tile-cover" data-tint={tint} aria-hidden="true">
        <SetArt src={art} fallback={set.id.toUpperCase()} codeClass="set-tile-code" imageClass={logo ? undefined : 'set-tile-artwork'} />
      </div>
      <div className="set-tile-body">
        <h2>{title}</h2>
        {fold(title) !== fold(original) && original !== set.id && set.lang === 'ja' && <p className="set-tile-meta">{original}</p>}
        <p className="set-tile-meta">{metadata.filter(Boolean).join(' · ')}</p>
        {set.hasChecklist === false && <p className="set-tile-meta">Чекліст ще не додано</p>}
        {owned > 0 && <span className="set-tile-owned">Зібрано {owned}</span>}
      </div>
    </a>
  );
}

export function CardTile({entry, set, owner, quantity}: {entry: ChecklistEntry; set: SetDetail; owner: SetOwner; quantity: number}) {
  const {card, local, unlisted} = entry;
  const title = cardName(entry);
  const printed = cardNumber(entry, set);
  const label = [title, printed].filter(Boolean).join(' · ');
  const library = imageVariant(card.image, '/high.webp');
  const mirror = mirroredCatalogImage(library);
  const full = local?.photo?.url || mirror || library || card.photo;
  const thumb = local?.photo?.thumb || mirror || imageVariant(card.image, '/low.webp') || card.photoThumb || full;
  const fallback = library && full !== library ? {url: library, thumb: imageVariant(card.image, '/low.webp')}
    : card.photo && full !== card.photo ? {url: card.photo} : undefined;
  return (
    <article className="set-card">
      {full ? <PhotoTrigger photo={{url: full, thumb}} label={label} placeholder={printed || 'Pokémon'}
        fallback={fallback} />
        : <div className="set-card-visual"><span>{printed || 'Pokémon'}</span></div>}
      <h2>{title}</h2>
      <div className="set-card-info">
        {printed && <span>{printed}</span>}
        {local?.rarity && <span>{local.rarity}</span>}
        {quantity > 0 && <span className="set-card-owned">Є ×{quantity}</span>}
        {local && local.pending > 0 && owner === 'all' && <span className="set-card-pending">У закупівлі ×{local.pending}</span>}
        {unlisted && !set.incomplete && <span>Поза чеклістом</span>}
      </div>
    </article>
  );
}

export function SetProgress({entries, quantity}: {entries: ChecklistEntry[]; quantity: (card?: ChecklistEntry['local']) => number}) {
  const checklist = entries.filter(({unlisted}) => !unlisted);
  const owned = checklist.filter(({local}) => quantity(local) > 0).length;
  const extras = entries.length - checklist.length;
  return (
    <div id="sets-progress" className="sets-progress">
      {checklist.length ? <>
        <div className="sets-progress-label"><span>Зібрано в сеті</span><strong>{owned} / {checklist.length}</strong></div>
        <progress value={owned} max={checklist.length} aria-label="Прогрес колекції" />
        {extras > 0 && <p className="set-tile-meta">Позицій Meest поза чеклістом: {extras}</p>}
      </> : <div className="sets-progress-label"><strong>Зібрано {entries.filter(({local}) => quantity(local) > 0).length}</strong></div>}
    </div>
  );
}
