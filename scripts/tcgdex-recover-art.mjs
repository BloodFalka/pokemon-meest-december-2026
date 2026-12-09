import { normalReferenceName } from './catalog-reference.mjs';

// TCGdex's asset manifest still lists these printed subsets under their parent
// expansions. The prefixed collector numbers are unique within each parent.
// https://github.com/tcgdex/cards-database/issues/2126
const subsets = {
  'swsh4.5sv': { parent: 'swsh4.5', number: /^SV\d{3}$/ },
  'swsh12.5gg': { parent: 'swsh12.5', number: /^GG\d{2}$/ },
  swsh9tg: { parent: 'swsh9', number: /^TG\d{2}$/ },
  swsh10tg: { parent: 'swsh10', number: /^TG\d{2}$/ },
  swsh11tg: { parent: 'swsh11', number: /^TG\d{2}$/ },
  swsh12tg: { parent: 'swsh12', number: /^TG\d{2}$/ },
};

const coverParents = {
  cel25cc: 'cel25',
  exu: 'ex10',
  rc: 'bw11',
};

// TCGdex still hosts the Celebrations reprints under numeric legacy asset IDs.
// The printed collector numbers and newer CC IDs follow a different order.
// Each legacy image was matched against the card title before adding this list.
const celebrations = {
  CC001: ['Blastoise', 27],
  CC002: ['Charizard', 28],
  CC003: ['Venusaur', 48],
  CC004: ['Imposter Professor Oak', 36],
  CC005: ['Dark Gyarados', 31],
  CC006: ['Here Comes Team Rocket!', 35],
  CC007: ["Rocket's Zapdos", 43],
  CC008: ["_____'s Pikachu", 26],
  CC009: ['Cleffa', 30],
  CC010: ['Shining Magikarp', 44],
  CC011: ["Team Magma's Groudon", 46],
  CC012: ["Rocket's Admin.", 42],
  CC013: ['Mew ex', 38],
  CC014: ['Gardevoir ex', 34],
  CC015: ['Umbreon ☆', 47],
  CC016: ['Claydol', 29],
  CC017: ['Luxray GL LV.X', 37],
  CC018: ['Garchomp C LV.X', 33],
  CC019: ['Donphan', 32],
  CC020: ['Reshiram', 41],
  CC021: ['Zekrom', 50],
  CC022: ['Mewtwo EX', 39],
  CC023: ['Xerneas EX', 49],
  CC024: ['M Rayquaza EX', 40],
  CC025: ['Tapu Lele GX', 45],
};

// The yellow "A" versions live in their original expansions on the CDN.
const yellowAlternates = {
  '24a': ['M Manectric-EX', 'xy4/24a'],
  '28a': ['Jolteon-EX', 'g1/28a'],
  '54a': ['Zygarde-EX', 'xy10/54a'],
  '55a': ['M Lucario-EX', 'xy3/55a'],
  '92a': ["Trainers' Mail", 'xy6/92a'],
  '107a': ['Professor Sycamore', 'xy9/107a'],
};

const verifiedLegacyArt = {
  cel25cc: { folder: 'swsh/cel25/', files: celebrations },
  xya: { folder: 'xy/', files: yellowAlternates },
};

export function restoreEnglishSetArt(summary, sourcesById) {
  const subset = Object.hasOwn(subsets, summary?.id) && subsets[summary.id];
  const parentId = subset?.parent ?? (Object.hasOwn(coverParents, summary?.id) && coverParents[summary.id]);
  if (!parentId) return summary;
  const parent = sourcesById.get(parentId);
  if (!parent) return summary;
  return { ...summary, logo: summary.logo || parent.logo, symbol: summary.symbol || parent.symbol };
}

export function restoreEnglishCardArt(detail) {
  if (!Array.isArray(detail?.cards)) return detail;

  const subset = Object.hasOwn(subsets, detail.id) && subsets[detail.id];
  const legacy = Object.hasOwn(verifiedLegacyArt, detail.id) && verifiedLegacyArt[detail.id];
  if (!subset && !legacy) return detail;

  const base = 'https://assets.tcgdex.net/en/' + (subset ? 'swsh/' + subset.parent + '/' : legacy.folder);
  const cards = detail.cards.map(card => {
    if (card.image || card.photo || card.photoThumb) return card;
    if (subset) {
      return subset.number.test(card.localId) ? { ...card, image: base + card.localId } : card;
    }
    if (!Object.hasOwn(legacy.files, card.localId)) return card;
    const [name, legacyPath] = legacy.files[card.localId];
    return normalReferenceName(name) === normalReferenceName(card.name)
      ? { ...card, image: base + legacyPath } : card;
  });
  return { ...detail, cards };
}
