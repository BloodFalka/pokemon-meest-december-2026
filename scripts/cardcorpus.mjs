import { createHash } from 'node:crypto';

const corpus = 'https://pokemon.cardcorpus.com/v1/';
const headers = {'user-agent': 'PokiCollectorCatalogMirror/1.0 (+https://bloodfalka.github.io/pokemon-meest-december-2026/)'};
const safeId = /^[\da-z][\da-z_+.-]{0,63}$/i;
const marketCurrencies = {cardmarket: 'EUR', tcgplayer: 'USD'};

export async function cardCorpusLegacyIds(load) {
  const {cards} = await load(corpus + 'ids/tcgdex.json', {headers});
  if (['ja', 'en', 'zh-cn', 'zh-tw', 'ko'].some(language => {
    const edition = cards?.[language];
    return !edition || typeof edition !== 'object' || Array.isArray(edition);
  })) throw new Error('Invalid CardCorpus TCGdex IDs');
  return cards;
}

function describeFinish(finish) {
  if (!finish) return 'Стандартна';
  const labels = {non_holo: 'Non-Holo', poke_ball: 'Poké Ball', master_ball: 'Master Ball'};
  return labels[finish] ?? finish.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export async function cardCorpusPrices(load, sourceIds) {
  const unique = [...new Set(sourceIds.filter(Boolean))];
  const snapshots = new Map();
  for (let index = 0; index < unique.length; index += 24) {
    const ids = unique.slice(index, index + 24);
    const url = new URL('https://prices.cardcorpus.com/sets.json');
    url.searchParams.set('sets', ids.join(','));
    const data = await load(url, {headers});
    if (!data?.sets || typeof data.sets !== 'object') throw new Error('Invalid CardCorpus price snapshot');
    for (const id of ids) if (data.sets[id]) snapshots.set(id, {cards: data.sets[id], dates: data});
  }
  return snapshots;
}

export async function cardCorpusMarketProducts(load) {
  const index = await load(corpus + 'marketplaces.json', {headers});
  if (!Array.isArray(index?.sets)) throw new Error('Invalid CardCorpus marketplace index');
  const available = new Set(index.sets);

  return async function addMarketProducts(set) {
    const sourceIds = new Set(set.cards.map(card => card.cardCorpus?.set).filter(id => available.has(id)));
    if (!sourceIds.size) return set;
    const sources = await Promise.all(Array.from(sourceIds, async id => {
      const data = await load(corpus + 'marketplaces/' + id + '.json', {headers});
      if (data?.set !== id || !data.cards) throw new Error('Invalid marketplace products for ' + id);
      return [id, data.cards];
    }));
    const bySet = new Map(sources);
    const cards = set.cards.map(card => {
      const record = bySet.get(card.cardCorpus?.set)?.[card.cardCorpus?.card];
      if (!record || !card.variants?.length) return card;
      const variants = card.variants.map(variant => {
        const mapping = record.variants?.[variant.id];
        const marketProducts = {};
        for (const market of Object.keys(marketCurrencies)) {
          const product = mapping?.[market]?.product;
          if (Number.isSafeInteger(product) && product > 0) marketProducts[market] = product;
        }
        return Object.keys(marketProducts).length ? {...variant, marketProducts} : variant;
      });
      return {...card, variants};
    });
    return {...set, cards};
  };
}

export function applyCardCorpusPrices(set, snapshots) {
  if (!Array.isArray(set?.cards)) return set;
  let updated = false;
  const cards = set.cards.map(card => {
    const ref = card.cardCorpus;
    if (!ref || !card.variants?.length) return card;
    const snapshot = snapshots.get(ref.set);
    if (!snapshot) return card;
    const quotes = snapshot.cards[ref.card];
    let changed = false;
    const variants = card.variants.map(variant => {
      const prices = [];
      for (const [market, currency] of Object.entries(marketCurrencies)) {
        const amount = quotes?.[variant.id]?.[market]?.price;
        const day = snapshot.dates[market]?.day;
        if (!Number.isFinite(amount) || amount < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')
          || snapshot.dates[market]?.currency !== currency) continue;
        prices.push({market, currency, amount, day});
      }
      const nextPrices = prices.length ? prices : undefined;
      if (JSON.stringify(variant.prices) === JSON.stringify(nextPrices)) return variant;
      changed = true;
      return {...variant, prices: nextPrices};
    });
    if (!changed) return card;
    updated = true;
    return {...card, variants};
  });
  return updated ? {...set, cards} : set;
}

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
    const compactSlug = slug.length <= 64 ? slug
      : slug.slice(0, 53).replace(/-+$/, '') + '-' + createHash('sha256').update(slug).digest('hex').slice(0, 10);
    const id = set.code && safeId.test(set.code) && codeCount.get(set.code.toUpperCase()) === 1 ? set.code : compactSlug;
    return {
      id, name: set.name, englishName: set.englishName, sourceId: set.id,
      releaseDate: set.released?.date,
      cardCount: {total: set.cardCount, official: set.printedTotal},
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
      const standard = variants.find(variant => variant.id === card.defaultVariant) ?? variants[0];
      const imageId = card.picture?.front?.image
        ?? standard?.picture?.front?.image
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
        cardCorpus: {set: source, card: card.id},
        defaultVariant: standard?.id,
        variants: variants.map(variant => {
          const front = variant.picture?.front;
          const borrowed = Boolean(front?.of && (front.of.set !== source || front.of.card !== card.id || front.of.id !== variant.id));
          const url = picture(front?.image, 960);
          return {id: variant.id, label: variant.name && variant.name !== 'Standard' ? variant.name : describeFinish(variant.finish),
            finish: variant.finish, photo: url ? {url, thumb: picture(front.image, 240)} : undefined,
            borrowedImage: borrowed || undefined};
        }),
      };
    });
    return {...common(set), id, cards};
  }

  return {index, detail};
}
