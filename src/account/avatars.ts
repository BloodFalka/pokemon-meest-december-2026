// Illustrations from the official Pokémon Pokédex at pokemon.com/us/pokedex.
export const avatars = {
  pikachu: {name: 'Pikachu', color: '#f8d875'},
  eevee: {name: 'Eevee', color: '#edba99'},
  umbreon: {name: 'Umbreon', color: '#a3aacd'},
  gengar: {name: 'Gengar', color: '#c8a7f5'},
  charizard: {name: 'Charizard', color: '#ffaf93'},
  mewtwo: {name: 'Mewtwo', color: '#d7baf5'},
  rayquaza: {name: 'Rayquaza', color: '#9bd6a1'},
  lugia: {name: 'Lugia', color: '#96c5f1'},
  greninja: {name: 'Greninja', color: '#8dbbeb'},
  lucario: {name: 'Lucario', color: '#91caca'},
  psyduck: {name: 'Psyduck', color: '#eedc8d'},
  jigglypuff: {name: 'Jigglypuff', color: '#f6afc4'},
} as const;

export type AvatarKey = keyof typeof avatars;

export function isAvatar(value: string | undefined): value is AvatarKey {
  return Boolean(value && Object.hasOwn(avatars, value));
}
