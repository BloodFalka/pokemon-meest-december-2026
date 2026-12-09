const titles: Record<string, string> = {
  C: 'Common', U: 'Uncommon', R: 'Rare', RR: 'Double Rare', AR: 'Art Rare',
  CHR: 'Character Rare', SR: 'Super Rare', SAR: 'Special Art Rare',
  UR: 'Ultra Rare', HR: 'Hyper Rare', S: 'Shiny', SSR: 'Shiny Super Rare', FUR: 'Futuristic Rare', MUR: 'Mega Ultra Rare',
};
const regular = new Set(['C', 'U', 'R']);
const colors: Record<string, string> = {
  'Holo Rare': 'R', 'Rare Holo': 'R', 'Double Rare': 'RR', 'Illustration Rare': 'AR',
  'Ultra Rare': 'SR', 'Special Illustration Rare': 'SAR', 'Hyper Rare': 'SAR',
  'Shiny Rare': 'CHR', 'Shiny Ultra Rare': 'SR', 'Secret Rare': 'SAR', UR: 'SAR', HR: 'SAR', FUR: 'SAR', MUR: 'SAR',
  'Classic Collection': 'Репринт 30th', 'RGB Rare': 'Репринт 30th',
  'Без даних': 'C',
};

export const rarityLabel = (rarity: string) => regular.has(rarity) ? titles[rarity] : rarity;

export function RarityBadge({rarity}: {rarity: string}) {
  return <span className="rarity-badge" data-rarity={colors[rarity] ?? rarity}
    title={regular.has(rarity) ? undefined : titles[rarity]}>{rarityLabel(rarity)}</span>;
}
