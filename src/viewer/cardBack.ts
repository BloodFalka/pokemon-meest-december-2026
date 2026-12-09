import type { CSSProperties } from 'react';
import { publicAsset } from '../data/format';
import type { Edition } from '../sets/models';

const japanese = './photos/pokemon-card-back-ja.webp';
// Original artwork from the Pokémon TCG Alternative Play Handbook, page 4.
// https://assets.pokemon.com/assets/cms2/pdf/trading-card-game/tcg-alternative-play-handbook-en.pdf#page=4
const international = './photos/pokemon-card-back-en.webp';
const backs: Record<Edition, string> = {
  ja: japanese,
  en: international,
  ko: international,
  'zh-cn': international,
  'zh-tw': international,
};

export function cardBackUrl(edition: Edition = 'ja') {
  return publicAsset(backs[edition]);
}

export function cardBackStyle(url: string): CSSProperties {
  return { '--card-back': `url("${url}")` } as CSSProperties;
}
