import type { Photo } from '../data/models';
import { photoPreviews } from '../data/photoPreviews';
import { orientCardScan } from './cardScan';
import { useImagePreview } from './useImagePreview';

export function CardThumbnail({photo, fallback, width, height, eager, className}: {
  photo?: Photo; fallback?: string; width?: number; height?: number; eager?: boolean; className?: string;
}) {
  const {props, key} = useImagePreview(photo ? photoPreviews(photo) : []);
  const src = props?.src ?? fallback;
  if (!src) return null;
  return <img key={key} {...props} src={src} className={className} sizes={width ? width + 'px' : undefined}
    onLoad={event => {
      orientCardScan(event.currentTarget);
      props?.onLoad();
    }} width={width} height={height} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" />;
}
