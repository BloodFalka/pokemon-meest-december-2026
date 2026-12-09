export interface WishCard {
  key: string;
  lang: 'ja' | 'en' | 'ko' | 'zh-cn' | 'zh-tw';
  set: string;
  cardId: string;
  label: string;
  query: string;
  thumbnail?: string;
  variant?: {id: string; label: string};
}

export function wishKey(lang: WishCard['lang'], set: string, cardId: string, variantId?: string) {
  return JSON.stringify(variantId ? [lang, set, cardId, variantId] : [lang, set, cardId]);
}
