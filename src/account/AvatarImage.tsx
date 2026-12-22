import type { CSSProperties } from 'react';
import { avatars } from './avatars';
import type { AvatarKey } from './avatars';

export function AvatarImage({avatar, eager}: {avatar: AvatarKey; eager?: boolean}) {
  return <span className="pokemon-avatar-art" style={{'--avatar-color': avatars[avatar].color} as CSSProperties}>
    <img src={import.meta.env.BASE_URL + 'avatars/' + avatar + '.png'} alt=""
      width="72" height="72" loading={eager ? 'eager' : 'lazy'} decoding="async" />
  </span>;
}
