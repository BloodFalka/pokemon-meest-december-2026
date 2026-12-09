const corpus = 'https://pokemon.cardcorpus.com/v1/';
const headers = {'user-agent': 'PokiCollectorCatalogMirror/1.0 (+https://bloodfalka.github.io/pokemon-meest-december-2026/)'};
const safeId = /^[\da-z][\da-z_+.-]{0,63}$/i;

export async function koreanCatalog(load) {
  const [{pictures}, {sets}] = await Promise.all([
    load(corpus + 'index.json', {headers}),
    load(corpus + 'sets/korean.json', {headers}),
  ]);
  if (!sets?.length || !pictures?.sized?.startsWith('https://img.cardcorpus.com/')) {
    throw new Error('Invalid Korean CardCorpus catalog');
  }
  const codeCount = new Map();
  for (const set of sets) {
    if (set.code && safeId.test(set.code)) {
      const code = set.code.toUpperCase();
      codeCount.set(code, (codeCount.get(code) ?? 0) + 1);
    }
  }

  const sources = new Map();
  const common = set => {
    const slug = set.id?.match(/^korean\/(.+)$/)?.[1];
    if (!slug || !safeId.test(slug)) throw new Error('Invalid Korean set identifier');
    const id = set.code && codeCount.get(set.code.toUpperCase()) === 1 ? set.code : slug;
    return {
      id, name: set.name, englishName: set.englishName,
      releaseDate: set.released?.date,
      cardCount: {total: set.cardCount},
      logo: picture(set.logo, 480), symbol: picture(set.symbol, 240),
    };
  };

  function picture(id, width) {
    return typeof id === 'string' && /^[\da-f]{32}$/i.test(id)
      ? pictures.sized.replace('{width}', String(width)).replace('{id}', id)
      : undefined;
  }

  const index = sets.map(set => {
    const summary = common(set);
    if (sources.has(summary.id)) throw new Error('Duplicate Korean set identifier ' + summary.id);
    sources.set(summary.id, set.id);
    return summary;
  });

  async function detail(id) {
    const source = sources.get(id);
    if (!source) return null;
    const set = await load(corpus + 'sets/' + source + '.json', {headers});
    if (!Array.isArray(set.cards)) throw new Error('Invalid Korean checklist ' + id);
    const cards = set.cards.map(card => {
      const imageId = card.picture?.front?.image;
      return {
        id: id + '-' + card.id,
        localId: card.number?.short ?? card.id,
        printedNumber: card.number?.printed,
        name: card.name,
        englishName: card.englishName,
        photo: picture(imageId, 960),
        photoThumb: picture(imageId, 240),
      };
    });
    return {...common(set), id, cards};
  }

  return {index, detail};
}
