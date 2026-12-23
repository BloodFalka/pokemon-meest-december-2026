import { useSyncExternalStore } from 'react';
import { readBrowserCurrency } from '../app/currencyPreference';
import type { Currency } from '../app/currencyPreference';
import type { CardFilterCounts, CardPage } from '../cards/catalog';
import { withRequestTimeout } from '../data/requestTimeout';
import type { NarutoCardPage, NarutoImages, NarutoProfileStats, NarutoScanResult, NarutoStats } from '../naruto/catalog';
import { collectorService } from '../data/service';
import type { WishCard } from '../wishlist/store';
import type { AvatarKey } from './avatars';
import type { ScanBox, ScanResult, ScanSelection } from './scan/photo';

export interface CollectorUser {
  id: string;
  email: string;
  nickname: string;
  avatar?: AvatarKey;
  currency?: Currency | null;
  naruto?: boolean;
}

export interface SavedCard {
  card: WishCard;
  quantity: number;
  favorite: boolean;
}

interface Session {
  user: CollectorUser;
  cards: SavedCard[];
}

interface AccountState {
  status: 'guest' | 'loading' | 'ready' | 'error';
  user?: CollectorUser;
  cards: ReadonlyMap<string, SavedCard>;
  busy: ReadonlySet<string>;
  currencySaving?: boolean;
  error?: string;
}

const storageKey = 'poki-collector-session-v1';
const endpoint = import.meta.env.DEV ? '/account' : collectorService + '/account';
const subscribers = new Set<() => void>();

function readToken() {
  try { return localStorage.getItem(storageKey); } catch { return null; }
}

let token = readToken();
const emptyCards = new Map<string, SavedCard>();
const emptyBusy = new Set<string>();
let state: AccountState = {status: token ? 'loading' : 'guest', cards: emptyCards, busy: emptyBusy};
let revision = 0;
let requestId = 0;
let initializedCurrencyFor: string | null = null;
let activeRefresh: {token: string; revision: number; promise: Promise<void>} | undefined;

function setState(next: AccountState) {
  state = next;
  for (const notify of subscribers) notify();
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}

export const useAccount = () => useSyncExternalStore(subscribe, () => state);
export const useSavedCard = (key: string) => useSyncExternalStore(subscribe, () => state.cards.get(key));
export const useCardBusy = (key: string) => useSyncExternalStore(subscribe, () => state.busy.has(key));

const messages: Record<string, string> = {
  invalid_email: 'Перевір адресу електронної пошти.',
  invalid_nickname: 'Нікнейм має містити від 2 до 32 символів.',
  invalid_avatar: 'Обери покемона з добірки.',
  invalid_currency: 'Обери валюту зі списку.',
  invalid_password: 'Введи пароль до 128 символів.',
  weak_password: 'Пароль має містити від 8 символів, малу й велику літеру, цифру та спецсимвол.',
  password_mismatch: 'Паролі не збігаються.',
  invalid_credentials: 'Неправильний імейл або пароль.',
  email_in_use: 'На цей імейл уже є акаунт. Спробуй увійти.',
  rate_limited: 'Забагато спроб. Спробуй ще раз через 15 хвилин.',
  collection_unavailable: 'Посилання на колекцію недоступне або відкликане.',
  naruto_private: 'Цей каталог Naruto доступний лише запрошеним акаунтам.',
  unauthorized: 'Сесія завершилася. Увійди знову.',
  scan_unavailable: 'Сканування зараз недоступне. Спробуй пізніше.',
  scan_failed: 'Не вдалося розпізнати фото. Спробуй ще раз.',
  invalid_scan_photo: 'Перезніми фото або вибери інший файл.',
  invalid_scan_selection: 'Один із вибраних варіантів більше недоступний у каталозі.',
  scan_quantity_limit: 'Одна з карт досягла ліміту в 9999 копій.',
  scan_batch_conflict: 'Цей пакет уже додано з іншим вибором. Онови колекцію.',
};

class AccountError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, payload?: unknown, sessionToken?: string | null, signal?: AbortSignal,
  timeout = signal ? 58_000 : 12_000,
): Promise<T> {
  const headers = new Headers();
  if (sessionToken) headers.set('Authorization', 'Bearer ' + sessionToken);
  if (payload !== undefined) headers.set('Content-Type', 'application/json');
  return withRequestTimeout(timeout, signal, async active => {
    const response = await fetch(endpoint + path, {
      method: payload === undefined ? 'GET' : 'POST',
      body: payload === undefined ? undefined : JSON.stringify(payload),
      headers,
      credentials: 'omit',
      cache: 'no-store',
      signal: active,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new AccountError(response.status, messages[data.error] ?? 'Акаунт тимчасово недоступний. Спробуй ще раз.');
    }
    return await response.json() as T;
  });
}

function clearSession() {
  token = null;
  activeRefresh = undefined;
  initializedCurrencyFor = null;
  try { localStorage.removeItem(storageKey); } catch { /* The current page still signs out. */ }
  setState({status: 'guest', cards: emptyCards, busy: emptyBusy});
}

export async function refreshAccount() {
  if (!token || state.busy.size || state.currencySaving) return;
  const savedToken = token;
  const version = revision;
  if (activeRefresh?.token === savedToken && activeRefresh.revision === version) return activeRefresh.promise;

  const promise = loadAccount(savedToken, version, ++requestId);
  activeRefresh = {token: savedToken, revision: version, promise};
  try {
    await promise;
  } finally {
    if (activeRefresh?.promise === promise) activeRefresh = undefined;
  }
}

async function loadAccount(savedToken: string, version: number, current: number) {
  if (state.status === 'error') setState({...state, status: 'loading', error: undefined});
  try {
    const session = await request<Session>('/session', undefined, savedToken);
    if (token !== savedToken || requestId !== current || revision !== version) return;
    const cards = new Map(session.cards.map(entry => [entry.card.key, entry]));
    setState({...state, status: 'ready', user: session.user, cards});
    const browserCurrency = session.user.currency === null && readBrowserCurrency();
    if (browserCurrency && initializedCurrencyFor !== savedToken) {
      initializedCurrencyFor = savedToken;
      void saveAccountCurrency(browserCurrency, true).catch(() => {});
    }
  } catch (error) {
    if (token !== savedToken || requestId !== current || revision !== version) return;
    if (error instanceof AccountError && error.status === 401) clearSession();
    else if (state.status !== 'ready') setState({...state, status: 'error', error: 'Не вдалося завантажити акаунт.'});
  }
}

function restoreAccountToken() {
  const next = readToken();
  if (next === token) return false;
  token = next;
  activeRefresh = undefined;
  setState({status: token ? 'loading' : 'guest', cards: emptyCards, busy: emptyBusy});
  return true;
}

export function startAccount() {
  void refreshAccount();
  window.addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    if (restoreAccountToken()) void refreshAccount();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      restoreAccountToken();
      void refreshAccount();
    }
  });
  window.addEventListener('focus', () => { void refreshAccount(); });
  window.addEventListener('online', () => { void refreshAccount(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshAccount();
  });
}

export async function authenticate(mode: 'login' | 'register', fields: Record<string, string>) {
  const result = await request<{token: string}>('/' + mode, fields);
  try {
    localStorage.setItem(storageKey, result.token);
  } catch {
    throw new Error('Дозволь зберігання даних у браузері, щоб увійти.');
  }
}

export async function signOut() {
  const sessionToken = token;
  if (!sessionToken) return;
  await request('/logout', {}, sessionToken);
  if (token === sessionToken) clearSession();
}

export function clearAccountError() {
  setState({...state, error: undefined});
}

export async function saveCard(card: WishCard, change: {delta: 1 | -1} | {favorite: boolean}) {
  if (!token || state.status !== 'ready' || state.busy.has(card.key)) return;
  const savedToken = token;
  const editingFavorite = 'favorite' in change;
  revision++;
  setState({...state, busy: new Set([...state.busy, card.key]), error: undefined});
  let reconcile = false;
  try {
    const saved = await request<{card: WishCard; quantity?: number; favorite?: boolean}>(
      editingFavorite ? '/favorites' : '/collection', {card, ...change}, savedToken);
    if (token !== savedToken) return;
    const cards = new Map(state.cards);
    const previous = cards.get(card.key);
    const entry = {
      card: saved.card,
      quantity: saved.quantity ?? previous?.quantity ?? 0,
      favorite: saved.favorite ?? previous?.favorite ?? false,
    };
    if (entry.quantity || entry.favorite) cards.set(card.key, entry);
    else cards.delete(card.key);
    setState({...state, cards});
  } catch (error) {
    if (token !== savedToken) return;
    if (error instanceof AccountError && error.status === 401) {
      clearSession();
      setState({...state, error: error.message});
    } else {
      reconcile = true;
      setState({...state, error: 'Не вдалося підтвердити зміну. Оновлюю дані акаунта.'});
    }
  } finally {
    if (token === savedToken) {
      const busy = new Set(state.busy);
      busy.delete(card.key);
      setState({...state, busy});
      if (!busy.size && (reconcile || state.error)) void refreshAccount();
    }
  }
}

async function sessionRequest<T>(path: string, payload?: unknown, signal?: AbortSignal, timeout?: number) {
  const activeToken = token;
  if (!activeToken || state.status !== 'ready') throw new Error(messages.unauthorized);
  try {
    const result = await request<T>(path, payload, activeToken, signal, timeout);
    if (activeToken !== token) throw new Error(messages.unauthorized);
    return result;
  } catch (error) {
    if (activeToken === token && error instanceof AccountError && error.status === 401) clearSession();
    throw error;
  }
}

export const loadNarutoSets = (signal: AbortSignal) =>
  sessionRequest<NarutoStats>('/naruto/sets', undefined, signal, 12_000);

export const loadNarutoProfile = (signal: AbortSignal) =>
  sessionRequest<NarutoProfileStats>('/naruto/profile', undefined, signal, 12_000);

export const saveNarutoFavorite = (id: string, favorite: boolean) =>
  sessionRequest<{favorite: boolean}>('/naruto/favorite', {id, favorite});

export const loadNarutoCards = (params: URLSearchParams, signal: AbortSignal) =>
  sessionRequest<NarutoCardPage>('/naruto/cards?' + params, undefined, signal, 12_000);

export const loadNarutoImages = (id: string, signal?: AbortSignal) =>
  sessionRequest<NarutoImages & Pick<NarutoCardPage, 'previewBack' | 'previewBackThumb'>>('/naruto/images?id=' + encodeURIComponent(id), undefined, signal, 12_000);

export const scanNarutoPhotos = (images: string[], signal: AbortSignal) =>
  sessionRequest<{cards: NarutoScanResult[]}>('/naruto/scan', {images}, signal);

export const saveNarutoQuantity = (id: string, before: number, quantity: number) =>
  sessionRequest<{quantity: number; conflict?: boolean}>('/naruto/quantity', {id, before, quantity});

export function isNarutoPrivate(error: unknown) {
  return error instanceof AccountError && error.status === 403;
}

export interface CollectionEntry {
  card: Omit<WishCard, 'query' | 'thumbnail'>;
  quantity: number;
}

interface PublicCollectionPage {
  nickname: string;
  cards: CollectionEntry[];
  next: string | null;
}

export const readCollectionShare = () =>
  sessionRequest<{token: string | null}>('/collection/share');

export const setCollectionShare = (enabled: boolean) =>
  sessionRequest<{token: string | null}>('/collection/share/update', {enabled});

export const readCollectionExport = () =>
  sessionRequest<{cards: CollectionEntry[]}>('/collection/export');

export async function readPublicCollection(shareToken: string, after: string, signal: AbortSignal) {
  const query = after ? '?' + new URLSearchParams({after}) : '';
  try {
    return await request<PublicCollectionPage>('/collection/public' + query, undefined, shareToken, signal, 12_000);
  } catch (error) {
    if (error instanceof AccountError && error.status === 404) return null;
    throw error;
  }
}

export async function saveAvatar(avatar: AvatarKey) {
  revision++;
  const {user} = await sessionRequest<{user: CollectorUser}>('/avatar', {avatar});
  revision++;
  if (state.user) setState({...state, user: {...state.user, avatar: user.avatar}});
}

export async function saveAccountCurrency(currency: Currency, initialize = false) {
  if (state.currencySaving || state.status !== 'ready') return;
  const activeToken = token;
  revision++;
  setState({...state, currencySaving: true});
  try {
    const saved = await sessionRequest<{currency: Currency}>('/currency', {currency, initialize});
    if (state.user) setState({...state, user: {...state.user, currency: saved.currency}});
  } finally {
    if (token === activeToken) setState({...state, currencySaving: false});
  }
}

export interface CollectionHistory {
  points: [day: number, usd: number, eur: number, pricedCopies: number, copies?: number][];
  trackedFrom?: number | null;
  events?: {day: number; added: number; removed: number}[];
  effects?: {
    day: number;
    inventory: [usd: number, eur: number];
    market: [usd: number, eur: number];
    newQuotes: [usd: number, eur: number];
  }[];
}

export const loadCollectionHistory = (signal: AbortSignal) =>
  sessionRequest<CollectionHistory>('/collection/history', undefined, signal, 12_000);

export const loadPersonalCardPage = (query: string, signal: AbortSignal) =>
  sessionRequest<CardPage>('/cards?' + query, undefined, signal, 10_000);

export const loadPersonalCardCounts = (query: string, signal: AbortSignal) =>
  sessionRequest<{counts: CardFilterCounts}>('/cards?' + query, undefined, signal, 10_000);

export const detectScanCards = (image: string, signal: AbortSignal, review = false) =>
  sessionRequest<{boxes: ScanBox[]; card: ScanResult | null}>('/scan/detect', {image, review}, signal);

export const readScanCards = (images: string[], signal: AbortSignal, review = false) =>
  sessionRequest<{cards: ScanResult[]}>('/scan/read', {images, review}, signal);

export const compareScanArtwork = (image: string, references: string[], signal: AbortSignal) =>
  sessionRequest<{index: number}>('/scan/compare', {image, references}, signal);

export function scanSaveRejected(error: unknown) {
  return error instanceof AccountError && error.status >= 400 && error.status < 500;
}

export async function saveScanCards(batchId: string, cards: ScanSelection[]) {
  const activeToken = token;
  const keys = Array.from(new Set(cards.map(({lang, setId, cardId, variantId}) =>
    JSON.stringify(variantId ? [lang, setId, cardId, variantId] : [lang, setId, cardId]))));
  if (keys.some(key => state.busy.has(key))) throw new Error('Дочекайся збереження попередньої зміни й повтори.');
  revision++;
  setState({...state, busy: new Set([...state.busy, ...keys])});
  try {
    const data = await sessionRequest<{added: number; cards: SavedCard[]}>('/scan/collection', {batchId, cards});
    const collection = new Map(state.cards);
    for (const key of keys) collection.delete(key);
    for (const entry of data.cards) collection.set(entry.card.key, entry);
    setState({...state, cards: collection});
    return data.added;
  } finally {
    if (activeToken === token) {
      const busy = new Set(state.busy);
      for (const key of keys) busy.delete(key);
      setState({...state, busy});
    }
  }
}
