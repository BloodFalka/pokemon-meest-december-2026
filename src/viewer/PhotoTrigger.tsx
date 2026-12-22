import { useState } from 'react';
import type { Photo } from '../data/models';
import { photoPreviews, type ImagePreview } from '../data/photoPreviews';
import { cardBackStyle, cardBackUrl } from './cardBack';
import { isLandscapeScan, orientCardScan } from './cardScan';
import { useOpenPhoto } from './PhotoViewer';
import type { PhotoGallery } from './models';
import { useImagePreview } from './useImagePreview';

interface Props {
  photo?: Photo;
  label: string;
  className?: string;
  fallback?: Photo | Photo[];
  placeholder?: string;
  eager?: boolean;
  sizes?: string;
  gallery?: PhotoGallery;
}

interface LoadedArtwork extends ImagePreview {
  attempt: string;
  sizes?: string;
  landscape: boolean;
}

export function PhotoTrigger({photo, label, className = '', fallback, placeholder, eager, sizes, gallery}: Props) {
  const open = useOpenPhoto();
  const isSet = placeholder !== undefined;
  const [displayed, setDisplayed] = useState<LoadedArtwork>();

  const alternatives = fallback ? (Array.isArray(fallback) ? fallback : [fallback]) : [];
  const photos = [photo, ...alternatives].filter((image): image is Photo => Boolean(image));
  const {candidate, props, key, ready} = useImagePreview(photos.flatMap((image, index) =>
    photoPreviews(image).map(preview => ({...preview, image, isFallback: index > 0}))), isSet ? orientCardScan : undefined);
  // Keep the decoded element mounted while the new source or layout size loads.
  const attempt = key && key + '\n' + (sizes ?? '');
  const retained = displayed && displayed.attempt !== attempt ? displayed : undefined;
  const currentReady = ready && !retained;
  const usingFallback = (candidate?.isFallback ?? !photo) && !isSet;
  const canOpen = Boolean(photos.length || gallery);
  const alt = usingFallback ? 'Фото відповідного лота Mercari' : label;
  const card = !usingFallback && (isSet || className.includes('card-art'));
  const item = gallery?.items[gallery.index];
  const back = card ? item?.back ?? cardBackUrl() : undefined;
  const classes = usingFallback ? className.replace('card-art', 'lot-art') : className;

  return (
    <button type="button"
      className={[isSet ? 'set-card-visual' : 'thumbnail', classes, currentReady && 'image-ready', retained && 'image-retained',
        props && !currentReady && 'image-pending', !props && !retained && 'missing'].filter(Boolean).join(' ')}
      style={back ? cardBackStyle(back) : undefined}
      disabled={!canOpen} title={!canOpen ? 'Фото недоступне' : undefined}
      aria-label={canOpen ? (isSet ? 'Відкрити карту ' : '') + alt : label + ' · фото недоступне'}
      onClick={event => {
        let ordered = photos;
        if (!isSet) ordered = [candidate?.image ?? photos[0]].filter((image): image is Photo => Boolean(image));
        else if (currentReady && candidate?.isFallback) {
          const preview = event.currentTarget.querySelector('img')?.currentSrc;
          ordered = [candidate.image, ...(preview ? [{url: preview}] : []), ...photos.filter(image => image !== candidate.image)];
        }
        open({photos: ordered, label: alt, card, back, thumbnail: event.currentTarget, gallery, input: event.detail ? 'pointer' : 'keyboard',
          rarity: item?.rarity, labelLanguage: item?.labelLanguage, originalName: item?.originalName});
      }}>
      {isSet && <span>{placeholder}</span>}
      {retained && <img key={retained.attempt} className="set-card-retained" src={retained.src} srcSet={retained.srcSet}
        sizes={retained.sizes} data-landscape-scan={retained.landscape ? '' : undefined}
        alt="" aria-hidden="true" referrerPolicy="no-referrer" />}
      {props && <img key={attempt} {...props} sizes={sizes} alt={isSet ? '' : alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
        onLoad={event => {
          const landscape = card && isLandscapeScan(event.currentTarget);
          orientCardScan(event.currentTarget, landscape);
          if (isSet && attempt) {
            setDisplayed({attempt, src: props.src, srcSet: props.srcSet, sizes, landscape});
          }
          props.onLoad();
        }} referrerPolicy="no-referrer" />}
    </button>
  );
}
