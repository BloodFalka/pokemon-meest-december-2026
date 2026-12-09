import { CollectorQuantity } from '../account/CollectorControls';
import { route } from '../app/navigation';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker } from '../app/VariantPicker';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import { firstPhotoThumbnail, photoPreviews } from '../data/photoPreviews';
import { mirroredCatalogImage } from '../data/service';
import { cardBackUrl } from '../viewer/cardBack';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { useImagePreview } from '../viewer/useImagePreview';
import { WishButton } from '../wishlist/Wishlist';
import { wishKey } from '../wishlist/store';
import { wishForVariant } from '../viewer/models';
import type { GalleryPhoto, PhotoGallery } from '../viewer/models';
import { cardName, cardNumber, checklistRarity, dateLabel, fold, imageVariant, localCards, setLogos, setName } from './catalog';
import { editionCodes } from './models';
import type { CatalogSet, ChecklistEntry, SetDetail } from './models';

const gridImageSizes = '(max-width: 640px) calc((100vw - 72px) / 2), (width < 700px) calc((100vw - 126px) / 3), '
  + '(width < 866px) calc((100vw - 156px) / 4), (width < 1032px) calc((100vw - 186px) / 5), '
  + '(width < 1128px) calc((100vw - 216px) / 6), 152px';

export function SetArt({logos, preview, fallback, imageClass, previewClass, codeClass, lazy = true}: {
  logos: string[]; preview?: string; fallback: string;
  imageClass?: string; previewClass?: string; codeClass: string; lazy?: boolean;
}) {
  const logoCandidates = logos.flatMap(source => [mirroredCatalogImage(source), source].filter(Boolean)
    .map(src => ({src, logo: true})));
  const cardCandidates = preview ? photoPreviews({url: preview}).map(source => ({...source, logo: false})) : [];
  const {candidate, props, key, ready} = useImagePreview([...logoCandidates, ...cardCandidates]);
  return <>
    <span className={codeClass} style={ready ? {visibility: 'hidden'} : undefined}>{fallback}</span>
    {props && <img key={key} {...props} sizes={lazy ? '112px' : '(max-width: 640px) 132px, 220px'}
      className={[candidate?.logo ? imageClass : previewClass ?? imageClass, 'set-art-image', ready && 'image-ready'].filter(Boolean).join(' ')}
      alt="" decoding="async" loading={lazy ? 'lazy' : 'eager'} referrerPolicy="no-referrer" />}
  </>;
}

export function SetTile({set, owned, chinese, hash}: {set: CatalogSet; owned: number; chinese: boolean; hash: string}) {
  const logos = setLogos(set);
  const sample = Array.from(localCards(set)?.values() ?? []).find(card => card.photo)?.photo;
  const art = (sample && firstPhotoThumbnail([sample])) ?? set.coverPreview;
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

export function setCardPhoto(entry: ChecklistEntry, set: CatalogSet): GalleryPhoto {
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
      thumbnail: firstPhotoThumbnail(photos)}};
}

export function CardTile({entry, set, owned, gallery, eager, selected, setLink}: {
  entry: ChecklistEntry; set: CatalogSet & Pick<SetDetail, 'incomplete'>; owned: boolean;
  gallery: PhotoGallery; eager: boolean; selected?: string; setLink?: string;
}) {
  const {unlisted} = entry;
  const title = cardName(entry);
  const printed = cardNumber(entry, set);
  const item = gallery.items[gallery.index];
  const {label, labelLanguage, originalName, rarity, wish, variants} = item;
  const variant = selectedCardVariant(item, selected);
  const wishChoice = wishForVariant(item, variant);
  const [photo, ...fallback] = imagesForVariant(item, variant);
  return (
    <article className="set-card h-full rounded-[13px] border border-solid border-line bg-surface p-2" data-owned={owned}>
      <div className="set-card-artwork">
        <PhotoTrigger photo={photo} label={label} placeholder={printed || 'Pokémon'} fallback={fallback} gallery={gallery} eager={eager}
          sizes={gridImageSizes} />
        {wishChoice && <WishButton card={wishChoice} />}
      </div>
      <h2 lang={labelLanguage}>{title}</h2>
      {originalName && <p className="set-card-translated" lang={originalName.language}>{originalName.text}</p>}
      <div className="set-card-info flex flex-wrap items-baseline gap-x-[7px] gap-y-1 text-muted">
        {printed && <span>{printed}</span>}
        {rarity && <RarityBadge rarity={rarity} />}
        {unlisted && !set.incomplete && <span>Поза чеклістом</span>}
      </div>
      {setLink && <a className="card-result-set" href={setLink}>
        <abbr title={set.lang}>{editionCodes[set.lang]}</abbr><span>{setName(set)}</span>
      </a>}
      {variant && variants && wish && <VariantPicker variants={variants} selected={variant} defaultVariant={item.defaultVariant} label={'Варіант · ' + label}
        onSelect={id => gallery.writeVariant?.(wish.key, id)} />}
      {wishChoice && <div className="set-card-counter"><CollectorQuantity card={wishChoice} /></div>}
    </article>
  );
}

export function SetProgress({entries, hasCard}: {entries: ChecklistEntry[]; hasCard: (entry: ChecklistEntry) => boolean}) {
  const checklist = entries.filter(({unlisted}) => !unlisted);
  const owned = checklist.filter(hasCard).length;
  return (
    <div id="sets-progress" className="sets-progress">
      {checklist.length ? <>
        <div className="sets-progress-label"><span>Зібрано в сеті</span><strong>{owned} / {checklist.length}</strong></div>
        <progress value={owned} max={checklist.length} aria-label="Прогрес колекції" />
      </> : <div className="sets-progress-label"><strong>Зібрано {entries.filter(hasCard).length}</strong></div>}
    </div>
  );
}
