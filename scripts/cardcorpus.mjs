const corpus = 'https://pokemon.cardcorpus.com/v1/';
const headers = {'user-agent': 'PokiCollectorCatalogMirror/1.0 (+https://bloodfalka.github.io/pokemon-meest-december-2026/)'};
const safeId = /^[\da-z][\da-z_+.-]{0,63}$/i;

export async function cardCorpusCatalog(load, catalog) {
  if (!['korean', 'japanese', 'english', 'zh-hans', 'zh-hant'].includes(catalog)) throw new Error('Unsupported CardCorpus catalog');
  const [{pictures}, {sets}] = await Promise.all([
    load(corpus + 'index.json', {headers}),
    load(corpus + 'sets/' + catalog + '.json', {headers}),
  ]);
  if (!sets?.length || !pictures?.sized?.startsWith('https://img.cardcorpus.com/')) {
    throw new Error('Invalid CardCorpus catalog ' + catalog);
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
    const slug = set.id?.startsWith(catalog + '/') ? set.id.slice(catalog.length + 1) : undefined;
    if (!slug || !/^[a-z\d][a-z\d-]{0,159}$/i.test(slug)) throw new Error('Invalid ' + catalog + ' set identifier');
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
    if ((catalog === 'korean' && !safeId.test(summary.id)) || sources.has(summary.id)) {
      throw new Error('Invalid or repeated ' + catalog + ' set identifier ' + summary.id);
    }
    sources.set(summary.id, set.id);
    return summary;
  });

  async function detail(id) {
    const source = sources.get(id);
    if (!source) return null;
    const set = await load(corpus + 'sets/' + source + '.json', {headers});
    if (!Array.isArray(set.cards)) throw new Error('Invalid ' + catalog + ' checklist ' + id);
    const cards = set.cards.map(card => {
      const variants = card.variants ?? [];
      const imageId = card.picture?.front?.image
        ?? variants.find(variant => variant.id === card.defaultVariant)?.picture?.front?.image
        ?? variants.find(variant => variant.picture?.front?.image)?.picture?.front.image;
      return {
        id: id + '-' + card.id,
        localId: card.number?.short ?? card.id,
        printedNumber: card.number?.printed,
        name: card.name,
        englishName: card.englishName,
        rarity: typeof card.rarity === 'string' ? card.rarity : undefined,
        photo: picture(imageId, 960),
        photoThumb: picture(imageId, 240),
      };
    });
    return {...common(set), id, cards};
  }

  return {index, detail};
}
