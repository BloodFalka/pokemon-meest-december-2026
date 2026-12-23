export function isLandscapeScan(image: HTMLImageElement) {
  return image.naturalWidth > image.naturalHeight;
}

export function orientCardScan(image: HTMLImageElement, landscape = isLandscapeScan(image)) {
  image.toggleAttribute('data-landscape-scan', landscape);
}
export function clearScanTurn(photo: HTMLImageElement | HTMLCanvasElement | null) {
  if (!photo) return;
  delete photo.dataset.scanTurns;
  delete photo.dataset.scanAxis;
  photo.style.removeProperty('--scan-rotation');
}
