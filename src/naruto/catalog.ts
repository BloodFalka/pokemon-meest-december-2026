export interface NarutoFacet {
  code: string;
  total: number;
}

export interface NarutoSet {
  id: string;
  code: string;
  name: string;
  month: string | null;
  cover?: string | null;
  rarities: NarutoFacet[];
  total: number;
  owned: number;
}

export interface NarutoStats {
  sets: NarutoSet[];
  total: number;
  owned: number;
  copies: number;
  rarities: NarutoFacet[];
  finishes: NarutoFacet[];
}

export interface NarutoImages {
  front: string | null;
  back: string | null;
}

export interface NarutoCard extends NarutoImages {
  id: string;
  code: string;
  characters: string[];
  finish: string;
  rarity: string;
  releaseCode: string;
  quantity: number;
}

export interface NarutoScanResult {
  code: string;
  candidates: Omit<NarutoCard, 'back'>[];
}

export interface NarutoCardPage {
  cards: NarutoCard[];
  next: string | null;
}

export const count = new Intl.NumberFormat('uk-UA');
export const releaseMonth = new Intl.DateTimeFormat('uk-UA', {month: 'long', year: 'numeric', timeZone: 'UTC'});

const finishNames: Record<string, string> = {
  STD: 'Звичайний', GOLD: 'Золотий', SILVER: 'Срібний', LEN: 'Лентикулярний', NONFOIL: 'Без фольги',
};

export const finishName = (finish: string) => finishNames[finish] ?? finish;
