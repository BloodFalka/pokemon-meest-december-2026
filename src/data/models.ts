export interface CardIdentity {
  set: string;
  number: string | null;
  name: string;
}

export interface CardCopy extends CardIdentity {
  qty: number;
  rarity: string;
}

export interface LotRef {
  id: string;
  quantity: number;
}

export interface PurchaseRow extends CardIdentity {
  variant: string;
  quantity: number;
  amount: number;
  grouped: boolean;
  pending: boolean;
  lots: LotRef[];
}

export interface Lot {
  title: string;
  link: string;
  day: number;
  status: string;
  quantity: number;
  unit: number;
  amount: number;
  note: string;
  photo: string;
  photoThumb?: string;
  cards: CardCopy[];
  allocationId?: string;
}

export interface Collection {
  rows: PurchaseRow[];
  lots: Record<string, Lot>;
}

export interface Photo {
  url: string;
  thumb?: string;
}
