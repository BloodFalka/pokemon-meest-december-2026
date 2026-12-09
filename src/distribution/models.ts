export const people = { max: 'Макс', anton: 'Антон' };
export type Person = keyof typeof people;
export type OwnerFilter = 'all' | Person | 'assigned' | 'free';
export type Counts = Record<Person | 'free', number>;
export type Copies = [max: number, anton: number];
export type Assignments = Record<string, Copies>;

export interface Board {
  revision: number;
  editable: boolean;
  assignments: Assignments;
  skipped?: number;
}

export interface AssignSet {
  type: 'assign-set';
  person: Person;
  before: [key: string, copies: Copies][];
  remainingOnly?: boolean;
}

export type Action = AssignSet
  | { type: 'change'; key: string; person: Person; delta: 1 | -1; before: Copies }
  | { type: 'import'; assignments: Assignments };
