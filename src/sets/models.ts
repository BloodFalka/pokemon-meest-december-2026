import type { Photo } from '../data/models';
import type { CardVariant } from '../data/cardVariants';

export const languageLabels = {
  ja: 'Японський реліз',
  ko: 'Корейський реліз',
  en: 'Англомовний реліз',
  'zh-cn': 'Китайська · спрощена',
  'zh-tw': 'Китайська · традиційна',
};
export type Edition = keyof typeof languageLabels;
export type Language = Edition | 'zh';
export const editionCodes: Record<Language, string> = {ja: 'JP', en: 'EN', ko: 'KR', zh: 'CN', 'zh-cn': 'CN', 'zh-tw': 'TW'};

export interface SetSummary {
  id: string;
  name: string;
  originalName?: string;
  englishName?: string;
  releaseDate?: string;
  logo?: string | null;
  symbol?: string | null;
  referenceLogo?: string;
  referenceSymbol?: string;
  coverPreview?: string;
  cardCount?: { total: number };
  hasChecklist?: boolean;
}

export interface SetCard {
  id: string;
  localId: string | null;
  name: string;
  englishName?: string;
  image?: string | null;
  photo?: string;
  photoThumb?: string;
  rarity?: string;
  printedNumber?: string;
  defaultVariant?: string;
  variants?: CardVariant[];
}

export interface SupplementalRelease extends SetSummary {
  sources: string[];
  cards: SetCard[];
}

export interface CatalogSet extends SetSummary {
  lang: Edition;
}

export interface SetDetail extends CatalogSet {
  cards: SetCard[];
  incomplete?: boolean;
}

export interface LocalCard {
  localId: string | null;
  name: string;
  number: string | null;
  rarity: string;
  photo?: Photo;
  bought: number;
  pending: number;
  boughtKeys: Set<string>;
}

export interface ChecklistEntry {
  card: SetCard;
  local?: LocalCard;
  unlisted?: boolean;
}

export type SetOwner = 'all' | 'max' | 'anton';
export type SetScope = 'all' | 'owned' | 'missing';
export type SetSort = 'new' | 'old' | 'name' | 'owned' | 'number';

export type SetResults =
  | { kind: 'index'; sets: CatalogSet[]; notice: string }
  | { kind: 'detail'; set: SetDetail; notice: string };
