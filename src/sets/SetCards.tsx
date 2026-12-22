import { route } from '../app/navigation';
import { Placeholder } from '../app/Placeholder';
import { firstPhotoThumbnail, photoPreviews } from '../data/photoPreviews';
import { catalogMirrorUrls } from '../data/service';
import { useImagePreview } from '../viewer/useImagePreview';
import { dateLabel, fold, localCards, setLogos, setName } from './catalog';
import { editionCodes } from './models';
import type { CatalogSet, ChecklistEntry } from './models';

export function SetArt({logos, preview, fallback, imageClass, previewClass, codeClass, lazy = true}: {
  logos: string[]; preview?: string; fallback: string;
  imageClass?: string; previewClass?: string; codeClass: string; lazy?: boolean;
}) {
  const logoCandidates = logos.flatMap(source => {
    const mirrors = catalogMirrorUrls(source);
    return (mirrors.length ? mirrors : [source]).map(src => ({src, logo: true}));
  });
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

export function SetProgress({entries, hasCard, pending}: {
  entries: ChecklistEntry[]; hasCard: (entry: ChecklistEntry) => boolean; pending: boolean;
}) {
  const checklist = entries.filter(({unlisted}) => !unlisted);
  const owned = checklist.filter(hasCard).length;
  return (
    <div id="sets-progress" className="sets-progress" aria-busy={pending}>
      {checklist.length ? <>
        <div className="sets-progress-label"><span>Зібрано в сеті</span><strong>
          <span className="sets-inline-count">{pending ? <Placeholder /> : owned}</span> / {checklist.length}
        </strong></div>
        <progress value={owned} max={checklist.length} aria-label="Прогрес колекції" aria-hidden={pending} />
      </> : <div className="sets-progress-label"><strong>Зібрано {pending ? <Placeholder /> : entries.filter(hasCard).length}</strong></div>}
    </div>
  );
}
