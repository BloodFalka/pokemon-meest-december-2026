import { normalReferenceName } from './catalog-reference.mjs';

const cardsApi = 'https://cdn.jsdelivr.net/npm/pokemon-tcg-pocket-database@2.14.0/dist/cards/';

// The image repository documents these paths for linking from a web app.
// Its card and logo artwork remains with the game's copyright holders.
// https://github.com/Vociferix/ptcgp-images#looking-up-paths-from-the-database
const imageRoot = 'https://raw.githubusercontent.com/Vociferix/ptcgp-images/72d80ecf9de6e327af52a0228d8431c217d54ab8/';
const supportedSets = { B2a: 'B2a', B1a: 'B1a', 'P-A': 'PROMO-A' };

export function pocketSetLogo(setId) {
  return setId === 'B2a' ? imageRoot + 'sets/logos/B2a.png' : undefined;
}

function pocketCardName(name) {
  // Some of the Pocket records in TCGdex omit the card's printed ex suffix.
  return normalReferenceName(String(name ?? '').normalize('NFKC').replace(/\s+ex$/i, ''));
}

export async function restorePocketArt(load, set) {
  if (!Array.isArray(set?.cards) || !Object.hasOwn(supportedSets, set.id)) return set;
  if (!set.cards.some(card => !card.image && !card.photo && !card.photoThumb)) return set;

  const sourceId = supportedSets[set.id];
  const candidates = await load(cardsApi + sourceId + '.no-image.min.json');
  if (!Array.isArray(candidates)) throw new Error('Invalid Pocket art index for ' + set.id);

  const names = new Map();
  for (const card of candidates) {
    if (card.set !== sourceId || !Number.isInteger(card.number)) continue;
    const name = pocketCardName(card.name);
    if (!name) continue;
    const previous = names.get(card.number);
    names.set(card.number, previous === undefined ? name : '');
  }
  const cards = set.cards.map(card => {
    if (card.image || card.photo || card.photoThumb || !/^\d{1,3}$/.test(card.localId)) return card;
    if (!names.get(Number(card.localId)) || names.get(Number(card.localId)) !== pocketCardName(card.name)) return card;
    const number = String(card.localId).padStart(3, '0');
    return { ...card, photo: imageRoot + 'cards/' + set.id + '/' + number + '.png' };
  });
  return { ...set, cards };
}
