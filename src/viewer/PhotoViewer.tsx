import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CollectorNotice, CollectorQuantity } from '../account/CollectorControls';
import { RarityBadge } from '../app/RarityBadge';
import { VariantPicker, VariantPrices } from '../app/VariantPicker';
import { WishButton } from '../wishlist/Wishlist';
import type { PhotoRequest, PhotoReview, ViewerState } from './models';
import { connectPhotoMotion } from './photoMotion';
import { useModalScroll } from './useModalScroll';

const openContext = createContext<(request: PhotoRequest) => void>(() => {});
const initial: ViewerState = { label: '', card: false, face: 'back', photoState: 'idle' };

export const useOpenPhoto = () => useContext(openContext);

export function PhotoViewer({children}: {children: ReactNode}) {
  const motionRef = useRef<ReturnType<typeof connectPhotoMotion>>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const neighbor = useRef<HTMLDivElement>(null);
  const neighborImage = useRef<HTMLImageElement>(null);
  const neighborBack = useRef<HTMLImageElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const backImage = useRef<HTMLImageElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initial);
  const [review, setReview] = useState<PhotoReview>();
  const reviewAction = useRef<(() => void) | undefined>(undefined);
  const sync = useModalScroll();

  useLayoutEffect(() => {
    if (!dialog.current || !stage.current || !frame.current || !neighbor.current || !neighborImage.current || !neighborBack.current
      || !surface.current || !turn.current || !preview.current || !image.current || !backImage.current || !form.current) return;
    const motion = connectPhotoMotion({
      dialog: dialog.current, stage: stage.current, frame: frame.current, surface: surface.current,
      neighbor: neighbor.current, neighborImage: neighborImage.current, neighborBack: neighborBack.current,
      turn: turn.current, preview: preview.current, image: image.current, backImage: backImage.current, form: form.current,
    }, setState, sync);
    motionRef.current = motion;
    return () => {
      motionRef.current = null;
      motion.dispose();
    };
  }, [sync]);

  const open = useCallback((request: PhotoRequest) => {
    if (!motionRef.current || !dialog.current || dialog.current.open) return;
    setReview(request.review);
    motionRef.current.open(request);
  }, []);

  function finishReview(action: () => void) {
    if (reviewAction.current) return;
    reviewAction.current = action;
    motionRef.current?.close();
  }

  function closeReview() {
    const action = reviewAction.current;
    reviewAction.current = undefined;
    setReview(undefined);
    action?.();
  }
  const {label, labelLanguage, originalName, card, face, photoState, position, rarity, variant, variants, wish, defaultVariant} = state;
  const loading = photoState === 'loading';
  const showAllScanVariants = review?.showAll;
  const scanVariantLabel = review ? variant?.label : undefined;
  const {skip, search} = review ?? {};
  return (
    <openContext.Provider value={open}>
      {children}
      <dialog ref={dialog} id="photo-dialog" aria-labelledby="photo-caption" onClose={closeReview}>
        {review && <div className="scan-modal-reference">
          <img src={review.photo} alt="Вирізка з твого фото" />
          <div><strong>{review.progress}</strong><span>{review.labels[state.position?.index ?? 0]}</span>
            {showAllScanVariants && <button type="button" className="scan-show-all" onClick={() => finishReview(showAllScanVariants)}>Усі варіанти</button>}</div>
        </div>}
        <div className="photo-header">
          <div className="photo-heading">
            <div className="photo-title">
              <h2 id="photo-caption" lang={labelLanguage}>{label.replace(/^(Зображення карти |Фото (лота )?Mercari [—–-] )/u, '')}</h2>
              {rarity && <RarityBadge rarity={rarity} />}
            </div>
            {originalName && <p className="photo-translated" lang={originalName.language}>{originalName.text}</p>}
          </div>
          <div className="photo-header-actions">
            {!review && wish && <WishButton card={wish} />}
            <form ref={form} method="dialog"><button className="close-photo" aria-label="Закрити фото" autoFocus>×</button></form>
          </div>
        </div>
        <div ref={stage} className="photo-stage" aria-busy={loading}>
          <div ref={neighbor} className="photo-neighbor" hidden aria-hidden="true">
            <div className="photo-turn photo-neighbor-turn">
              <div className="photo-face photo-face-back">
                <img ref={neighborBack} alt="" draggable={false} width="400" height="559" />
              </div>
              <div className="photo-face photo-face-front">
                <img ref={neighborImage} alt="" draggable={false} decoding="async" referrerPolicy="no-referrer" />
              </div>
            </div>
          </div>
          <div ref={frame} className="photo-frame" tabIndex={card ? 0 : -1} role={card ? 'button' : undefined}
            aria-label={card ? 'Перевернути карту' : undefined}
            aria-pressed={card ? face === 'back' : undefined} aria-disabled={card ? photoState !== 'ready' : undefined}>
            <div ref={surface} className="photo-surface">
              <div ref={turn} className="photo-turn">
                <div className="photo-face photo-face-back" aria-hidden="true">
                  <img ref={backImage} alt="" draggable={false} width="400" height="559" />
                </div>
                <div className="photo-face photo-face-front">
                  <img ref={preview} className="photo-preview" alt="" aria-hidden="true" draggable={false} />
                  <img ref={image} id="large-photo" alt={label} decoding="async" fetchPriority="high" draggable={false} referrerPolicy="no-referrer" aria-hidden={card && face === 'back' || undefined} />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="photo-toolbar">
          {!review && wish && <div className="photo-collector"><span>У колекції</span><CollectorQuantity card={wish} /><CollectorNotice /></div>}
          {!review && variant && variants && <VariantPicker variants={variants} selected={variant} defaultVariant={defaultVariant} label="Варіант карти"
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
            <button type="button" aria-label={review ? "Наступний варіант" : "Наступна карта"} aria-disabled={position.index >= position.length - 1}
              onClick={() => motionRef.current?.navigate(1)}><span aria-hidden="true" /></button>
          </div>}
          {scanVariantLabel && (!position || position.length === 1) &&
            <div className="scan-gallery-position" role="status"><small>Варіант карти</small><strong className="scan-variant-value">{scanVariantLabel}</strong></div>}
          {review && variant && <VariantPrices variant={variant} />}
          <p id="photo-status" role="status" className={loading && card ? 'visually-hidden' : undefined}>
            {loading ? 'Завантажую фото…' : photoState === 'failed' ? 'Не вдалося завантажити фото.' : ''}
          </p>
        </div>
        {review && <div className="scan-modal-actions">
          {skip && <button type="button" className="scan-secondary" onClick={() => finishReview(skip)}>Пропустити</button>}
          {search && <button type="button" className="scan-secondary" onClick={() => finishReview(search)}>Інша карта</button>}
          <button type="button" className="scan-primary" onClick={() => finishReview(() => review.choose(position?.index ?? 0))}>
            {position && position.length > 1 ? 'Обрати' : 'Підтвердити'}
          </button>
        </div>}
      </dialog>
    </openContext.Provider>
  );
}
