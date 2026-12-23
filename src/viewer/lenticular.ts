export type LenticularFrame = readonly [left: number, top: number, width: number, height: number];

export function prepareLenticular(
  canvas: HTMLCanvasElement, image: HTMLImageElement, frames: readonly LenticularFrame[],
) {
  if (frames.length < 2 || image.naturalWidth !== 320 || image.naturalHeight !== 450) return;
  if (frames.some(([x, y, w, h]) => x < 0 || y < 0 || w <= 0 || h <= 0 ||
    x + w > image.naturalWidth || y + h > image.naturalHeight)) return;
  const context = canvas.getContext('2d');
  if (!context) return;
  canvas.width = frames[0][2];
  canvas.height = frames[0][3];
  canvas.toggleAttribute('data-landscape-scan', canvas.width > canvas.height);

  const draw = (index: number, opacity: number) => {
    const [x, y, w, h] = frames[index];
    context.globalAlpha = opacity;
    context.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
  };

  let previous = -1;
  return (position: number) => {
    const step = Math.round(position * 24);
    if (step === previous) return;
    previous = step;
    const lower = Math.floor(step / 24);
    // Keep the scenes clear across most angles and fade only near their boundary.
    const fraction = Math.max(0, Math.min(1, (step / 24 - lower - .35) / .3));
    context.clearRect(0, 0, canvas.width, canvas.height);
    draw(lower, 1);
    if (fraction > 0) draw(lower + 1, fraction);
    context.globalAlpha = 1;
  };
}
