import { CollectorQuantity } from '../account/CollectorControls';
import { route } from '../app/navigation';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker } from '../app/VariantPicker';
import { imagesForVariant, selectedCardVariant } from '../data/cardVariants';
import { firstPhotoThumbnail } from '../data/photoPreviews';
import { catalogMirrorUrls } from '../data/service';
import { cardName, cardNumber, checklistRarity, fold, imageVariant, setName } from '../sets/catalog';
import { editionCodes } from '../sets/models';
import type { CatalogSet, ChecklistEntry } from '../sets/models';
import { cardBackUrl } from '../viewer/cardBack';
import { wishForVariant } from '../viewer/models';
import type { GalleryPhoto, PhotoGallery } from '../viewer/models';
import { PhotoTrigger } from '../viewer/PhotoTrigger';
import { WishButton } from '../wishlist/WishButton';
import { wishKey } from '../wishlist/store';

const gridImageSizes = '(max-width: 640px) calc((100vw - 72px) / 2), (width < 700px) calc((100vw - 126px) / 3), '
  + '(width < 866px) calc((100vw - 156px) / 4), (width < 1032px) calc((100vw - 186px) / 5), '
  + '(width < 1128px) calc((100vw - 216px) / 6), 152px';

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

export function CardTile({title, number, note, owned, gallery, layout, eager, selected, set, hash = ''}: {
  title: string; number?: string; note?: string; owned: boolean; gallery: PhotoGallery;
  layout: 'grid' | 'list'; eager: boolean; selected?: string;
  set: CatalogSet; hash?: string;
}) {
  const item = gallery.items[gallery.index];
  const {label, labelLanguage, originalName, rarity, wish, variants, printing} = item;
  const variant = selectedCardVariant(item, selected);
  const wishChoice = wishForVariant(item, variant);
  const [photo, ...fallback] = item.fixedWish ? item.photos : imagesForVariant(item, variant);
  return <article className="library-card" data-owned={owned}>
    <div className="set-card-artwork">
      <PhotoTrigger key={variant?.id} photo={photo} label={label} placeholder={number || 'Pokémon'} fallback={fallback}
        gallery={gallery} eager={eager} sizes={layout === 'list' ? '(max-width: 640px) 54px, 64px'
          : gridImageSizes} />
    </div>
    <div className="library-card-details">
      <h3 lang={labelLanguage}>{title}</h3>
      {originalName && <p className="set-card-translated" lang={originalName.language}>{originalName.text}</p>}
      <a className="card-result-set" href={route('sets', hash, {lang: set.lang, set: set.id})}>
        <span className="card-result-edition">{editionCodes[set.lang]}</span><span>{setName(set)}</span>
      </a>
      <div className="set-card-info">
        {number && <span>{number}</span>}
        {rarity && <RarityBadge rarity={rarity} />}
        {note && <span>{note}</span>}
      </div>
    </div>
    <div className="library-card-footer">
      <div className="library-card-market">
        {variant && variants ? <VariantPicker variants={variants} selected={variant} defaultVariant={item.defaultVariant} label={'Варіант · ' + label} language={wish?.lang} printing={printing}
          onSelect={id => wish && gallery.writeVariant?.(wish.key, id)} />
          : <span className="library-no-price">Ціни немає</span>}
      </div>
      {wishChoice && <div className="library-card-counter"><CollectorQuantity card={wishChoice} compact /></div>}
    </div>
    {wishChoice && <div className="library-card-favorite"><WishButton card={wishChoice} /></div>}
  </article>;
}
