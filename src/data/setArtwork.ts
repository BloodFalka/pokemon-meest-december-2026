export const localSetLogos: Readonly<Record<string, string>> = {
  'ja:m6a': 'photos/set-logos/ja-m6a.webp',
  'ja:m7': 'photos/set-logos/ja-m7.webp',
  'en:b2a': 'photos/set-logos/en-b2a.webp',
};

export function universalSetArtworkKey(source: string) {
  const match = /^https:\/\/assets\.tcgdex\.net\/univ\/([a-z\d_-]+)\/([a-z\d_.-]+)\/(logo|symbol)\.webp$/i.exec(source);
  if (match) return 'photos/set-logos/tcgdex/' + match.slice(1).join('.') + '.webp';
}
