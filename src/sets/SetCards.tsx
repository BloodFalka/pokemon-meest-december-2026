import { useState } from 'react';
import { route } from '../app/navigation';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker } from '../app/VariantPicker';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import { publicAsset } from '../data/format';
import { mirroredCatalogImage } from '../data/service';
import { cardBackUrl } from '../viewer/cardBack';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { WishButton } from '../wishlist/Wishlist';
import { wishKey } from '../wishlist/store';
import { wishForVariant } from '../viewer/models';
import type { GalleryPhoto, PhotoGallery } from '../viewer/models';
import { cardName, cardNumber, checklistRarity, dateLabel, fold, imageVariant, localCards, setLogos, setName } from './catalog';
import { editionCodes } from './models';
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
  const metadata = [set.id.toUpperCase(), dateLabel(set.releaseDate), total ? 'Карт: ' + total : '', chinese ? editionCodes[set.lang] : ''];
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
  const title = cardName(entry);
  const printed = cardNumber(entry, set);
  const label = [title, printed].filter(Boolean).join(' · ');
  const photos = choices.filter(choice => choice !== undefined);
  const originalName = set.lang !== 'en' && fold(card.name) !== fold(title) ? {text: card.name, language: set.lang} : undefined;
  const labelLanguage = card.englishName?.trim() ? 'en' : entry.unlisted ? undefined : set.lang;
  return {label, labelLanguage, originalName, photos, back: cardBackUrl(set.lang), rarity: checklistRarity(entry), defaultVariant: card.defaultVariant, variants: card.variants,
    wish: {key: wishKey(set.lang, set.id, card.id), lang: set.lang, set: set.id, cardId: card.id, label, query: printed || title,
      thumbnail: photos[0]?.thumb ?? photos[0]?.url}};
}

export function CardTile({entry, set, owner, quantity, gallery, eager, selected}: {
  entry: ChecklistEntry; set: SetDetail; owner: SetOwner; quantity: number; gallery: PhotoGallery; eager: boolean; selected?: string;
}) {
  const {local, unlisted} = entry;
  const title = cardName(entry);
  const printed = cardNumber(entry, set);
  const item = gallery.items[gallery.index];
  const {label, labelLanguage, originalName, rarity, wish, variants} = item;
  const variant = selectedCardVariant(item, selected);
  const wishChoice = wishForVariant(item, variant);
  const [photo, ...fallback] = imagesForVariant(item, variant);
  return (
    <article className="set-card h-full rounded-[13px] border border-solid border-line bg-surface p-2">
      <div className="set-card-artwork">
        <PhotoTrigger photo={photo} label={label} placeholder={printed || 'Pokémon'} fallback={fallback} gallery={gallery} eager={eager} />
        {wishChoice && <WishButton card={wishChoice} />}
      </div>
      <h2 lang={labelLanguage}>{title}</h2>
      {originalName && <p className="set-card-translated" lang={originalName.language}>{originalName.text}</p>}
      <div className="set-card-info flex flex-wrap items-baseline gap-x-[7px] gap-y-1 text-muted">
        {printed && <span>{printed}</span>}
        {rarity && <RarityBadge rarity={rarity} />}
        {quantity > 0 && <span className="set-card-owned">Є ×{quantity}</span>}
        {local && local.pending > 0 && owner === 'all' && <span className="set-card-pending">У закупівлі ×{local.pending}</span>}
        {unlisted && !set.incomplete && <span>Поза чеклістом</span>}
      </div>
      {variant && variants && wish && <VariantPicker variants={variants} selected={variant} defaultVariant={item.defaultVariant} label={'Варіант · ' + label}
        onSelect={id => gallery.writeVariant?.(wish.key, id)} />}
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
