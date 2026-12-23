import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CollectorNotice, CollectorQuantity } from '../account/CollectorControls';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker, VariantPrice } from '../app/VariantPicker';
import { WishButton } from '../wishlist/WishButton';
import { CardThumbnail } from './CardThumbnail';
import { cardBackUrl } from './cardBack';
import { orientCardScan } from './cardScan';
import { PriceHistory } from '../cards/PriceHistory';
import type { PhotoRequest, PhotoReview, ViewerState } from './models';
import { connectPhotoMotion } from './photoMotion';
import { useModalScroll } from './useModalScroll';

const openContext = createContext<(request: PhotoRequest) => void>(() => {});
const initial: ViewerState = { label: '', card: false, face: 'back', photoState: 'idle' };

export const useOpenPhoto = () => useContext(openContext);

function showBack(photo: HTMLImageElement) {
  orientCardScan(photo);
  photo.setAttribute('data-back-ready', '');
}

function retryBack(photo: HTMLImageElement) {
  const example = photo.dataset.exampleSrc;
  delete photo.dataset.exampleSrc;
  if (example) {
    orientCardScan(photo, false);
    photo.setAttribute('data-back-example', '');
    photo.src = example;
  } else photo.removeAttribute('src');
}

export function PhotoViewer({children}: {children: ReactNode}) {
  const motionRef = useRef<ReturnType<typeof connectPhotoMotion>>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const neighbor = useRef<HTMLDivElement>(null);
  const neighborImage = useRef<HTMLImageElement>(null);
  const neighborLens = useRef<HTMLCanvasElement>(null);
  const neighborBack = useRef<HTMLImageElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const lensCanvas = useRef<HTMLCanvasElement>(null);
  const backImage = useRef<HTMLImageElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initial);
  const [tab, setTab] = useState<'card' | 'prices'>('card');
  const [review, setReview] = useState<PhotoReview>();
  const [fitCardScan, setFitCardScan] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [zoom, setZoom] = useState<{src: string; label: string}>();
  const [enlarged, setEnlarged] = useState(false);
  const zoomDialog = useRef<HTMLDialogElement>(null);
  const reviewAction = useRef<(() => void) | undefined>(undefined);
  const sync = useModalScroll();

  useLayoutEffect(() => {
    if (!dialog.current || !stage.current || !frame.current || !neighbor.current || !neighborImage.current || !neighborLens.current || !neighborBack.current
      || !surface.current || !turn.current || !preview.current || !image.current || !lensCanvas.current || !backImage.current || !form.current) return;
    const motion = connectPhotoMotion({
      dialog: dialog.current, stage: stage.current, frame: frame.current, surface: surface.current,
      neighbor: neighbor.current, neighborImage: neighborImage.current, neighborLens: neighborLens.current, neighborBack: neighborBack.current,
      turn: turn.current, preview: preview.current, image: image.current, lensCanvas: lensCanvas.current,
      backImage: backImage.current, form: form.current,
    }, setState, sync);
    motionRef.current = motion;
    return () => {
      motionRef.current = null;
      motion.dispose();
    };
  }, [sync]);

  const open = useCallback((request: PhotoRequest) => {
    if (!motionRef.current || !dialog.current || dialog.current.open) return;
    setTab('card');
    setReview(request.review);
    setFitCardScan(Boolean(request.fitCardScan));
    motionRef.current.open(request);
  }, []);

  useLayoutEffect(() => {
    if (zoom && !zoomDialog.current?.open) zoomDialog.current?.showModal();
  }, [zoom]);

  function inspect(src: string, label: string) {
    if (!src) return;
    setEnlarged(false);
    setZoom({src, label});
  }

  function finishReview(action: () => void) {
    if (reviewAction.current) return;
    reviewAction.current = action;
    motionRef.current?.close();
  }

  function closeReview() {
    const action = reviewAction.current;
    reviewAction.current = undefined;
    setReview(undefined);
    setFitCardScan(false);
    setComparing(false);
    zoomDialog.current?.close();
    action?.();
  }
  const {label, labelLanguage, originalName, card, face, photoState, position, galleryItem, rarity, variant, variants, wish, defaultVariant, printing} = state;
  const loading = photoState === 'loading';
  const hasHistory = Boolean(!review && printing && variant);
  const hasControls = hasHistory || Boolean(!review && (wish || galleryItem?.favoriteControl));
  const showPrices = hasHistory && tab === 'prices';
  const showAllScanVariants = review?.showAll;
  const scanVariantLabel = review ? variant?.label : undefined;
  const {skip, search} = review ?? {};
  const match = review?.matches[position?.index ?? 0];
  return (
    <openContext.Provider value={open}>
      {children}
      <dialog ref={dialog} id="photo-dialog" aria-labelledby="photo-caption" data-view={showPrices ? 'prices' : 'card'}
        data-photo-controls={hasControls || undefined} data-scan-comparing={comparing || undefined}
        data-fit-card-scan={fitCardScan || undefined}
        onClose={closeReview} onKeyDownCapture={event => {
          if (comparing && event.key === 'Escape') {
            event.preventDefault();
            setComparing(false);
          }
        }}>
        <div className="photo-header">
          {showPrices && wish && <button className="photo-price-thumb" type="button"
            aria-label="Повернутися до карти" onClick={() => {
              setTab('card');
              dialog.current?.querySelector<HTMLButtonElement>('#photo-tab-card')?.focus();
            }}>
            <CardThumbnail photo={wish.thumbnail ? {url: wish.thumbnail} : undefined} fallback={cardBackUrl(wish.lang)}
              width={34} height={48} eager />
          </button>}
          <div className="photo-heading">
            {review && <p className="scan-compare-progress">{review.progress}</p>}
            <div className="photo-title">
              <h2 id="photo-caption" lang={labelLanguage}>{label.replace(/^(Зображення карти |Фото (лота )?Mercari [—–-] )/u, '')}</h2>
              {galleryItem?.rarityBadge ?? (rarity && <RarityBadge rarity={rarity} />)}
            </div>
            {!comparing && originalName && <p className="photo-translated" lang={originalName.language}>{originalName.text}</p>}
          </div>
          <div className="photo-header-actions">
            {review && <button type="button" className="scan-compare-toggle" aria-expanded={comparing} aria-controls="scan-comparison"
              onClick={() => setComparing(value => !value)}>
              {!comparing && <img src={review.photo} alt="" />}
              {comparing ? 'До карти' : 'Порівняти'}
            </button>}
            <form ref={form} method="dialog"><button className="close-photo" aria-label="Закрити фото" autoFocus>×</button></form>
          </div>
        </div>
        {hasControls && <div className="photo-view-controls">
          {hasHistory && <div className="photo-view-tabs" role="tablist" aria-label="Перегляд карти" onKeyDown={event => {
            const next = event.key === 'Home' ? 'card' : event.key === 'End' ? 'prices'
              : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (showPrices ? 'card' : 'prices') : undefined;
            if (!next) return;
            event.preventDefault();
            setTab(next);
            event.currentTarget.querySelector<HTMLButtonElement>('#photo-tab-' + next)?.focus();
          }}>
            <button id="photo-tab-card" type="button" role="tab" aria-controls="scan-comparison" aria-selected={!showPrices}
              tabIndex={showPrices ? -1 : 0} onClick={() => setTab('card')}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="5" y="3" width="14" height="18" rx="2" /><path d="m8 14 3-4 5 6H8" />
              </svg>
              Карта
            </button>
            <button id="photo-tab-prices" type="button" role="tab" aria-controls="photo-price-panel" aria-selected={showPrices}
              tabIndex={showPrices ? 0 : -1} onClick={() => setTab('prices')}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4v16h16M7 15l4-4 3 2 5-6" /></svg>
              Ціни
            </button>
          </div>}
          {!review && wish && <WishButton card={wish} showLabel />}
          {!review && galleryItem?.favoriteControl}
        </div>}
        <div className="scan-comparison" id="scan-comparison" inert={showPrices}
          role={hasHistory ? 'tabpanel' : undefined} aria-labelledby={hasHistory ? 'photo-tab-card' : undefined}>
          {review && comparing && <div className="scan-compare-pane">
            <div className="scan-compare-heading">
              <strong>Твоє фото</strong>
              <button type="button" className="scan-zoom-button" aria-label="Збільшити твоє фото"
                onClick={() => inspect(review.photo, 'Твоє фото')}><ZoomIcon /></button>
            </div>
            <div className="scan-compare-source"><img src={review.photo} alt="Карта на твоєму фото" draggable={false} /></div>
          </div>}
          <div className="scan-compare-match">
            {comparing && <div className="scan-compare-heading">
              <strong>Каталог</strong>
              <button type="button" className="scan-zoom-button" aria-label="Збільшити збіг" disabled={photoState !== 'ready'}
                onClick={() => inspect(image.current?.currentSrc || image.current?.src || '', label)}><ZoomIcon /></button>
            </div>}
            <div ref={stage} className="photo-stage" aria-busy={loading}>
              <div ref={neighbor} className="photo-neighbor" hidden aria-hidden="true">
                <div className="photo-turn photo-neighbor-turn">
                  <div className="photo-face photo-face-back">
                    <img ref={neighborBack} alt="" draggable={false} width="400" height="559" referrerPolicy="no-referrer"
                      onLoad={event => showBack(event.currentTarget)} onError={event => retryBack(event.currentTarget)} />
                    <span className="photo-back-placeholder">Скан звороту відсутній</span>
                  </div>
                  <div className="photo-face photo-face-front">
                    <img ref={neighborImage} alt="" draggable={false} decoding="async" referrerPolicy="no-referrer" />
                    <canvas ref={neighborLens} className="photo-lenticular" aria-hidden="true" />
                  </div>
                </div>
              </div>
              <div ref={frame} className="photo-frame" tabIndex={card && !review ? 0 : -1} role={card && !review ? 'button' : undefined}
                aria-label={card && !review ? 'Перевернути карту' : undefined}
                aria-pressed={card && !review ? face === 'back' : undefined} aria-disabled={card && !review ? photoState !== 'ready' : undefined}>
                <div ref={surface} className="photo-surface">
                  <div ref={turn} className="photo-turn">
                    <div className="photo-face photo-face-back" aria-hidden={face !== 'back' || undefined}>
                      <img ref={backImage} alt={'Зворот карти · ' + label} draggable={false} width="400" height="559" referrerPolicy="no-referrer"
                        onLoad={event => showBack(event.currentTarget)}
                        onError={event => retryBack(event.currentTarget)} />
                      <span className="photo-back-placeholder">Скан звороту відсутній</span>
                      <span className="photo-back-example">Типовий задник</span>
                    </div>
                    <div className="photo-face photo-face-front">
                      <img ref={preview} className="photo-preview" alt="" aria-hidden="true" draggable={false} />
                      <img ref={image} id="large-photo" alt={label} decoding="async" fetchPriority="high" draggable={false} referrerPolicy="no-referrer" aria-hidden={card && face === 'back' || undefined} />
                      <canvas ref={lensCanvas} className="photo-lenticular" role="img" aria-label={label}
                        aria-hidden={face !== 'front' || undefined} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {comparing && review && match && <div className="scan-compare-details">
            <table aria-label="Дані з фото і каталогу">
              <colgroup><col /><col /><col /></colgroup>
              <thead className="visually-hidden"><tr><td /><th scope="col">Твоє фото</th><th scope="col">Збіг у каталозі</th></tr></thead>
              <tbody>
                <tr><th scope="row">Номер</th><td>{review.sourceDetails.number || '—'}</td><td>{match.number || '—'}</td></tr>
                <tr><th scope="row">Сет</th><td>{review.sourceDetails.set || '—'}</td><td>{match.set || '—'}</td></tr>
                <tr><th scope="row">Мова</th><td>{review.sourceDetails.language || '—'}</td><td>{match.language || '—'}</td></tr>
              </tbody>
            </table>
            {match.difference && <p className="scan-compare-difference" role="status">{match.difference}</p>}
          </div>}
        </div>
        <div className="photo-toolbar" inert={showPrices}>
          {!review && wish && <div className="photo-collector"><span>У колекції</span><CollectorQuantity card={wish} /><CollectorNotice /></div>}
          {!review && galleryItem?.collectionControl}
          {!review && variant && variants && <VariantPicker variants={variants} selected={variant} defaultVariant={defaultVariant} label="Варіант карти" language={wish?.lang} printing={printing}
            onSelect={id => motionRef.current?.selectVariant(id)} />}
          {position && (!review || position.length > 1) && <div className={scanVariantLabel ? "photo-gallery-nav scan-variant-nav" : "photo-gallery-nav"}
            role="group" aria-label={review ? "Варіанти карти" : "Навігація між картами"}>
            <button type="button" aria-label={review ? "Попередній варіант" : "Попередня карта"} aria-disabled={position.index === 0}
              onClick={() => motionRef.current?.navigate(-1)}><span aria-hidden="true" /></button>
            <span className={scanVariantLabel ? "photo-gallery-position scan-gallery-position" : "photo-gallery-position"}
              role="status" aria-live="polite" aria-atomic="true">
              {scanVariantLabel && <strong className="scan-variant-value">{scanVariantLabel}</strong>}
              {position.index + 1} / {position.length}<span className="visually-hidden"> · {label}{rarity ? ' · ' + rarity : ''}</span>
            </span>
            <button type="button" aria-label={review ? "Наступний варіант" : "Наступна карта"} aria-disabled={!position.more && position.index >= position.length - 1}
              onClick={() => motionRef.current?.navigate(1)}><span aria-hidden="true" /></button>
          </div>}
          {scanVariantLabel && (!position || position.length === 1) &&
            <div className="scan-gallery-position" role="status"><small>Варіант карти</small><strong className="scan-variant-value">{scanVariantLabel}</strong></div>}
          {showAllScanVariants && <button type="button" className="scan-show-all" onClick={() => finishReview(showAllScanVariants)}>Усі варіанти</button>}
          {review && variant && <VariantPrice variant={variant} language={wish?.lang} />}
          <p id="photo-status" role="status" className={loading && card ? 'visually-hidden' : undefined}>
            {loading ? 'Завантажую фото…' : photoState === 'failed' ? 'Не вдалося завантажити фото.' : ''}
          </p>
        </div>
        {hasHistory && <section className="photo-price-panel" id="photo-price-panel" role="tabpanel" aria-labelledby="photo-tab-prices"
          hidden={!showPrices} tabIndex={0}>
          {showPrices && printing && variant && <PriceHistory printing={printing} variant={variant}
            key={JSON.stringify([printing, variant.id])} />}
        </section>}
        {review && <div className="scan-modal-actions">
          {skip && <button type="button" className="scan-secondary" onClick={() => finishReview(skip)}>Пропустити</button>}
          {search && <button type="button" className="scan-secondary" onClick={() => finishReview(search)}>Інша карта</button>}
          <button type="button" className="scan-primary" onClick={() => finishReview(() => review.choose(position?.index ?? 0))}>
            {position && position.length > 1 ? 'Обрати' : 'Підтвердити'}
          </button>
        </div>}
      </dialog>
      <dialog ref={zoomDialog} className="scan-image-detail" aria-labelledby="scan-image-detail-title" onClose={() => setZoom(undefined)}>
        {zoom && <>
          <header>
            <h2 id="scan-image-detail-title">{zoom.label}</h2>
            <button type="button" className="scan-zoom-button" onClick={() => setEnlarged(value => !value)} aria-pressed={enlarged}>
              {enlarged ? 'Зменшити' : 'Збільшити'}
            </button>
            <form method="dialog"><button className="scan-zoom-button" aria-label="Повернутися до порівняння" autoFocus>×</button></form>
          </header>
          <div className="scan-image-detail-scroll" data-enlarged={enlarged}><img src={zoom.src} alt={zoom.label} draggable={false} /></div>
        </>}
      </dialog>
    </openContext.Provider>
  );
}

function ZoomIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5M8 10.5h5m-2.5-2.5v5" />
  </svg>;
}
