import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { avatars } from './avatars';
import type { AvatarKey } from './avatars';

export function AvatarImage({avatar, eager}: {avatar?: AvatarKey; eager?: boolean}) {
  const image = useRef<HTMLImageElement>(null);
  const [result, setResult] = useState<{avatar: AvatarKey; state: 'ready' | 'failed'}>();
  const option = avatar ? avatars[avatar] : undefined;
  const state = avatar && result?.avatar === avatar ? result.state : 'loading';

  useLayoutEffect(() => {
    const element = image.current;
    if (avatar && element?.complete && element.naturalWidth) {
      setResult({avatar, state: 'ready'});
    }
  }, [avatar]);

  async function reveal(element: HTMLImageElement, selected: AvatarKey) {
    try {
      await element.decode();
    } catch {
      // An image that has already loaded can still be painted by the browser.
    }
    if (image.current === element) {
      setResult({avatar: selected, state: element.naturalWidth ? 'ready' : 'failed'});
    }
  }

  return <span className="pokemon-avatar-art" data-avatar-state={state} aria-hidden="true"
    style={option ? {'--avatar-color': option.color} as CSSProperties : undefined}>
    <span className="avatar-skeleton" />
    {avatar && <img key={avatar} ref={image} src={import.meta.env.BASE_URL + 'avatars/' + avatar + '.png'} alt=""
      width="72" height="72" loading={eager ? 'eager' : 'lazy'} decoding="async"
      onLoad={event => void reveal(event.currentTarget, avatar)}
      onError={() => setResult({avatar, state: 'failed'})} />}
    {state === 'failed' && <span className="avatar-image-fallback">{option?.name[0]}</span>}
  </span>;
}
