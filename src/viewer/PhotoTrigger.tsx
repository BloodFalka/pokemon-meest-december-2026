import { useState } from 'react';
import { publicAsset } from '../data/format';
import type { Photo } from '../data/models';
import { cardBackStyle, cardBackUrl } from './cardBack';
import { useOpenPhoto } from './PhotoViewer';
import type { PhotoGallery } from './models';

interface Props {
  photo?: Photo;
  label: string;
  className?: string;
  fallback?: Photo | Photo[];
  placeholder?: string;
  eager?: boolean;
  gallery?: PhotoGallery;
}

const loaded = new Set<string>();

export function PhotoTrigger({photo, label, className = '', fallback, placeholder, eager, gallery}: Props) {
  const open = useOpenPhoto();
  const [failures, setFailures] = useState<string[]>([]);
  const [readySrc, setReadySrc] = useState('');
  const isSet = placeholder !== undefined;

  const alternatives = fallback ? (Array.isArray(fallback) ? fallback : [fallback]) : [];
  const photos = [photo, ...alternatives].filter((image): image is Photo => Boolean(image));
  const candidates = photos.flatMap((image, index) =>
    [image.thumb, image.url].map(url => ({url, image, isFallback: index > 0})));
  const candidate = candidates.find(({url}) => url && !failures.includes(url));
  const src = candidate?.url;
  const displayed = candidate?.image;
  const usingFallback = candidate?.isFallback && !isSet;
  const alt = usingFallback ? 'Фото відповідного лота Mercari' : label;
  const card = !usingFallback && (isSet || className.includes('card-art'));
  const item = gallery?.items[gallery.index];
  const back = card ? item?.back ?? cardBackUrl() : undefined;
  const classes = usingFallback ? className.replace('card-art', 'lot-art') : className;
  const ready = src && (readySrc === src || loaded.has(src));

  return (
    <button type="button"
      className={[isSet ? 'set-card-visual' : 'thumbnail', classes, ready && 'image-ready', src && !ready && 'image-pending', !src && 'missing'].filter(Boolean).join(' ')}
      style={back ? cardBackStyle(back) : undefined}
      disabled={!src && !gallery} title={!src && !gallery ? 'Фото недоступне' : undefined}
      aria-label={src || gallery ? (isSet ? 'Відкрити карту ' : '') + alt : label + ' · фото недоступне'}
      onClick={event => {
        if (!displayed && !gallery) return;
        const ordered = displayed ? [displayed, ...(isSet ? photos.filter(image => image !== displayed) : [])] : photos;
        open({photos: ordered, label: alt, card, back, thumbnail: event.currentTarget, gallery, input: event.detail ? 'pointer' : 'keyboard',
          rarity: item?.rarity, labelLanguage: item?.labelLanguage, originalName: item?.originalName});
      }}>
      {isSet && <span>{placeholder}</span>}
      {src && <img key={src} src={publicAsset(src)} alt={isSet ? '' : alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => { loaded.add(src); setReadySrc(src); }}
        onError={() => { loaded.delete(src); setFailures(previous => [...previous, src]); }} />}
    </button>
  );
}
