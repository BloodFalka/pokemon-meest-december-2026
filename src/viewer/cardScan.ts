export function isLandscapeScan(image: HTMLImageElement) {
  return image.naturalWidth > image.naturalHeight;
}

export function orientCardScan(image: HTMLImageElement, landscape = isLandscapeScan(image)) {
  image.toggleAttribute('data-landscape-scan', landscape);
}
