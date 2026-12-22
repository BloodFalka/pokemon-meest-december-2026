import { CollectorQuantity } from '../account/CollectorControls';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker } from '../app/VariantPicker';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import { firstPhotoThumbnail } from '../data/photoPreviews';
import { catalogMirrorUrls } from '../data/service';
import { cardName, cardNumber, checklistRarity, fold, imageVariant } from '../sets/catalog';
import type { CatalogSet, ChecklistEntry } from '../sets/models';
import { cardBackUrl } from '../viewer/cardBack';
import { wishForVariant } from '../viewer/models';
import type { GalleryPhoto, PhotoGallery } from '../viewer/models';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { WishButton } from '../wishlist/WishButton';
import { wishKey } from '../wishlist/store';

export function setCardPhoto(entry: ChecklistEntry, set: CatalogSet): GalleryPhoto {
  const {card, local} = entry;
  const library = imageVariant(card.image, '/high.webp');
  const official = card.photo?.startsWith('https://www.30th.pokemon-card.com/images/m6a/cards/')
    ? {url: card.photo, thumb: local?.photo?.thumb ?? card.photoThumb} : undefined;
  const choices = [
    official,
    local?.photo,
    !official && card.photo ? {url: card.photo, thumb: card.photoThumb} : undefined,
    ...catalogMirrorUrls(library).map(url => ({url})),
  ];
  const title = cardName(entry);
  const printed = cardNumber(entry, set);
  const label = [title, printed].filter(Boolean).join(' · ');
  const photos = choices.filter(choice => choice !== undefined);
  const originalName = set.lang !== 'en' && fold(card.name) !== fold(title) ? {text: card.name, language: set.lang} : undefined;
  const labelLanguage = card.englishName?.trim() ? 'en' : entry.unlisted ? undefined : set.lang;
  return {label, labelLanguage, originalName, photos, back: cardBackUrl(set.lang), printing: card.cardCorpus, rarity: checklistRarity(entry), defaultVariant: card.defaultVariant, variants: card.variants,
    wish: {key: wishKey(set.lang, set.id, card.id), lang: set.lang, set: set.id, cardId: card.id, label, query: printed || title,
      thumbnail: firstPhotoThumbnail(photos)}};
}

export function CardTile({title, number, note, owned, gallery, layout, eager, selected, set, setLink}: {
  title: string; number?: string; note?: string; owned: boolean; gallery: PhotoGallery;
  layout: 'grid' | 'list'; eager: boolean; selected?: string;
  set?: {label: string; edition: string}; setLink?: string;
}) {
  const item = gallery.items[gallery.index];
  const {label, labelLanguage, originalName, rarity, wish, variants} = item;
  const variant = selectedCardVariant(item, selected);
  const wishChoice = wishForVariant(item, variant);
  const [photo, ...fallback] = item.fixedWish ? item.photos : imagesForVariant(item, variant);
  return <article className="library-card" data-owned={owned}>
    <div className="set-card-artwork">
      <PhotoTrigger photo={photo} label={label} placeholder={number || 'Pokémon'} fallback={fallback}
        gallery={gallery} eager={eager} sizes={layout === 'list' ? '(max-width: 640px) 54px, 64px'
          : '(max-width: 640px) calc((100vw - 72px) / 2), 330px'} />
    </div>
    <div className="library-card-details">
      <h3 lang={labelLanguage}>{title}</h3>
      {originalName && <p className="set-card-translated" lang={originalName.language}>{originalName.text}</p>}
      <div className="set-card-info">
        {number && <span>{number}</span>}
        {rarity && <RarityBadge rarity={rarity} />}
        {note && <span>{note}</span>}
      </div>
      {set && (setLink ? <a className="card-result-set" href={setLink}>
        <span className="card-result-edition">{set.edition}</span><span>{set.label}</span>
      </a> : <p className="card-result-set"><span className="card-result-edition">{set.edition}</span><span>{set.label}</span></p>)}
    </div>
    <div className="library-card-footer">
      <div className="library-card-market">
        {variant && variants ? <VariantPicker variants={variants} selected={variant} defaultVariant={item.defaultVariant} label={'Варіант · ' + label} language={wish?.lang}
          onSelect={id => wish && gallery.writeVariant?.(wish.key, id)} />
          : <span className="library-no-price">Ціни немає</span>}
      </div>
      {wishChoice && <div className="library-card-counter"><CollectorQuantity card={wishChoice} /></div>}
    </div>
    {wishChoice && <div className="library-card-favorite"><WishButton card={wishChoice} /></div>}
  </article>;
}
