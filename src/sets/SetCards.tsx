import { useState } from 'react';
import { route } from '../app/navigation';
import { RarityBadge } from '../app/RarityBadge';
import { publicAsset } from '../data/format';
import { mirroredCatalogImage } from '../data/service';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import type { GalleryPhoto, PhotoGallery } from '../viewer/models';
import { cardName, cardNumber, checklistRarity, dateLabel, fold, imageVariant, localCards, setLogos, setName } from './catalog';
import { languageLabels } from './models';
import type { CatalogSet, ChecklistEntry, SetDetail, SetOwner } from './models';

export function SetArt({logos, preview, fallback, imageClass, previewClass, codeClass, lazy = true}: {
  logos: string[]; preview?: string; fallback: string;
  imageClass?: string; previewClass?: string; codeClass: string; lazy?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState('');
  const logoCandidates = logos.flatMap(source => [mirroredCatalogImage(source), source]);
  const logo = logoCandidates.find(candidate => candidate && !failed.includes(candidate));
  const previewSource = preview && [mirroredCatalogImage(preview.replace(/\/low\.webp$/, '/high.webp')), preview]
    .find(candidate => candidate && !failed.includes(candidate));
  const image = logo || previewSource;
  return <>
    <span className={codeClass} style={loaded && loaded === image ? {visibility: 'hidden'} : undefined}>{fallback}</span>
    {image && <img key={image} src={image} className={[logo ? imageClass : previewClass ?? imageClass,
      'set-art-image', loaded === image && 'image-ready'].filter(Boolean).join(' ')} alt="" decoding="async"
      loading={lazy ? 'lazy' : 'eager'} referrerPolicy="no-referrer" onLoad={() => setLoaded(image)}
      onError={() => setFailed(previous => [...previous, image])} />}
  </>;
}

export function SetTile({set, owned, chinese, hash}: {set: CatalogSet; owned: number; chinese: boolean; hash: string}) {
  const logos = setLogos(set);
  const sample = Array.from(localCards(set)?.values() ?? []).find(card => card.photo)?.photo;
  const art = publicAsset(sample?.thumb ?? sample?.url ?? set.coverPreview ?? '');
  const tint = set.id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  const title = setName(set);
  const original = set.originalName ?? set.name;
  const total = set.cardCount?.total;
  const metadata = [set.id, dateLabel(set.releaseDate), total ? 'Карт: ' + total : '', chinese ? languageLabels[set.lang] : ''];
  return (
    <a className="set-tile block h-full overflow-hidden rounded-2xl border border-solid border-line bg-surface text-ink no-underline shadow-panel"
      href={route('sets', hash, {lang: set.lang, set: set.id})}>
      <div className="set-tile-cover relative grid place-items-center overflow-hidden" data-tint={tint} aria-hidden="true">
        <SetArt logos={logos} preview={art} fallback={set.id.toUpperCase()} codeClass="set-tile-code" previewClass="set-tile-artwork" />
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

export function setCardPhoto(entry: ChecklistEntry, set: SetDetail): GalleryPhoto {
  const {card, local} = entry;
  const library = imageVariant(card.image, '/high.webp');
  const mirror = mirroredCatalogImage(library);
  const official = card.photo?.startsWith('https://www.30th.pokemon-card.com/images/m6a/cards/')
    ? {url: card.photo, thumb: local?.photo?.thumb ?? card.photoThumb} : undefined;
  const choices = [
    official,
    local?.photo,
    mirror ? {url: mirror} : undefined,
    library ? {url: library, thumb: imageVariant(card.image, '/low.webp')} : undefined,
    !official && card.photo ? {url: card.photo, thumb: card.photoThumb} : undefined,
  ];
  const title = cardName(entry, set.lang);
  const translation = set.lang !== 'en' && fold(card.englishName) !== fold(title) ? card.englishName : undefined;
  return {label: [title, cardNumber(entry, set)].filter(Boolean).join(' · '), translation,
    photos: choices.filter(choice => choice !== undefined), rarity: checklistRarity(entry)};
}

export function CardTile({entry, set, owner, quantity, gallery, eager}: {
  entry: ChecklistEntry; set: SetDetail; owner: SetOwner; quantity: number; gallery: PhotoGallery; eager: boolean;
}) {
  const {local, unlisted} = entry;
  const title = cardName(entry, set.lang);
  const printed = cardNumber(entry, set);
  const {label, translation, rarity, photos: [photo, ...fallback]} = gallery.items[gallery.index];
  return (
    <article className="set-card h-full rounded-[13px] border border-solid border-line bg-surface p-2">
      {photo ? <PhotoTrigger photo={photo} label={label} placeholder={printed || 'Pokémon'}
        fallback={fallback} gallery={gallery} eager={eager} />
        : <div className="set-card-visual"><span>{printed || 'Pokémon'}</span></div>}
      <h2>{title}</h2>
      {translation && <p className="set-card-translated" lang="en">{translation}</p>}
      <div className="set-card-info flex flex-wrap items-baseline gap-x-[7px] gap-y-1 text-muted">
        {printed && <span>{printed}</span>}
        {rarity && <RarityBadge rarity={rarity} />}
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
