import { route } from '../app/navigation';
import { Placeholder } from '../app/Placeholder';
import { usePrices } from '../app/currency';
import type { MarketPrice } from '../data/cardVariants';
import { firstPhotoThumbnail, photoPreviews } from '../data/photoPreviews';
import type { ImagePreview } from '../data/photoPreviews';
import { cardCorpusImage, cardCorpusImageUrls, catalogMirrorUrls, collectionMediaPath, collectionMediaUrls, collectorService } from '../data/service';
import { universalSetArtworkKey } from '../data/setArtwork';
import { useImagePreview } from '../viewer/useImagePreview';
import { dateLabel, fold, localCards, setLogos, setName } from './catalog';
import { editionCodes } from './models';
import type { CatalogSet, ChecklistEntry } from './models';

type SetImage = ImagePreview & {logo: boolean; product?: boolean};

export function SetArt({logos, preview, fallback, imageClass, previewClass, codeClass, lazy = true}: {
  logos: string[]; preview?: string; fallback: string;
  imageClass?: string; previewClass?: string; codeClass: string; lazy?: boolean;
}) {
  const logoCandidates = logos.flatMap<SetImage>(source => {
    const corpus = cardCorpusImage(source);
    if (corpus) return cardCorpusImageUrls(corpus.hash, corpus.size).map(src => ({src, logo: true}));
    const path = collectionMediaPath(source);
    if (path?.startsWith('photos/set-covers/')) return collectionMediaUrls(path).map(src => ({src, logo: true, product: true}));
    if (path?.startsWith('photos/set-logos/')) return collectionMediaUrls(path).map(src => ({src, logo: true}));
    const universal = universalSetArtworkKey(source);
    const mirrors = universal ? [collectorService + '/media/' + universal] : catalogMirrorUrls(source);
    return [...mirrors, source].map(src => ({src, logo: true}));
  });
  const cardCandidates = preview ? photoPreviews({url: preview}).map(source => ({...source, logo: false})) : [];
  const {candidate, props, key, ready} = useImagePreview<SetImage>([...logoCandidates, ...cardCandidates]);
  return <>
    <span className={codeClass} style={ready ? {visibility: 'hidden'} : undefined}>{fallback}</span>
    {props && <img key={key} {...props} sizes={lazy ? '112px' : '(max-width: 640px) 132px, 220px'}
      className={[candidate?.logo ? imageClass : previewClass ?? imageClass, 'set-art-image', candidate?.product && 'set-product-image', ready && 'image-ready'].filter(Boolean).join(' ')}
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

export function SetProgress({entries, hasCard, pending, estimate}: {
  entries: ChecklistEntry[]; hasCard: (entry: ChecklistEntry) => boolean; pending: boolean;
  estimate?: ReadonlyMap<string, MarketPrice>;
}) {
  const {currency, convertPrice, formatPrice} = usePrices();
  const checklist = entries.filter(({unlisted}) => !unlisted);
  const owned = checklist.filter(hasCard).length;
  const missing = checklist.length - owned;
  const amounts = new Map<MarketPrice['currency'], number>();
  for (const {amount, currency: from} of estimate?.values() ?? []) {
    amounts.set(from, (amounts.get(from) ?? 0) + amount);
  }
  const parts = [...amounts].map(([from, amount]) => ({from, amount, converted: convertPrice(amount, from)}));
  const sum = parts.every(part => part.converted !== undefined)
    ? formatPrice(parts.reduce((total, part) => total + (part.converted ?? 0), 0), {from: currency})
    : parts.map(({from, amount}) => formatPrice(amount, {from})).join(' + ');
  return (
    <div id="sets-progress" className="sets-progress" aria-busy={pending}>
      {checklist.length ? <>
        <div className="sets-progress-label"><span>Зібрано в сеті</span><strong>
          <span className="sets-inline-count">{pending ? <Placeholder /> : owned}</span> / {checklist.length}
        </strong></div>
        <progress value={owned} max={checklist.length} aria-label="Прогрес колекції" aria-hidden={pending} />
        {estimate && <div className="sets-completion-cost">
          <span>{pending ? <>Бракує <Placeholder /></> : missing ? <>Бракує <strong>{missing}</strong></> : 'Сет зібрано'}</span>
          {pending ? <Placeholder className="sets-estimate-placeholder" /> : missing > 0 &&
            <strong>{estimate.size ? '≈ ' + sum : 'Цін поки немає'}</strong>}
          {!pending && missing > 0 && estimate.size > 0 && estimate.size < missing &&
            <small>Є ціни для {estimate.size} з {missing} карт</small>}
        </div>}
      </> : <div className="sets-progress-label"><strong>Зібрано {pending ? <Placeholder /> : entries.filter(hasCard).length}</strong></div>}
    </div>
  );
}
