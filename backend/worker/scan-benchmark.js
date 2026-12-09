const scanBenchmarkDigest = '96a27005af51605d9a8bd21fde180cd7ec84dffb3733ba4465b3161296a69bea';
const scanBenchmarkEnds = 1796861152909;
const scanBenchmarkPath = '/_card-photo-benchmark';
const scanBenchmarkModels = new Map([
  ['gpt-5.4-nano', 'none'], ['gpt-5.4-mini', 'none'],
  ['gpt-6-luna', 'low'], ['gpt-6.1-terra', 'low'], ['gpt-6.2-sol', 'low'],
]);
const scanBenchmarkPrompts = {
  ocr: 'For each numbered crop return one record with its image index, printed language, set code, collector number and exact card title. '
    + 'Use only visible evidence, and an empty string for unreadable or missing text. Use unknown for uncertain language. '
    + 'Each image is one card with its lower-left footer enlarged underneath. Look there for the collector number and set code. '
    + 'Independently identify the illustrated Pokémon species in English as subject, if recognizable. Leave subject empty for unreadable art, Trainer cards, or Energy. '
    + 'For Japanese cards transcribe the visible Japanese title exactly, including its voicing marks. '
    + 'The title is the large bold name at the very top of the card, above the illustration, usually left of HP. Attack names in the body are never the title. '
    + 'Look in the small lower-left box beside the collector number for the alphanumeric expansion code, such as M6a. '
    + 'A code may also appear on the lower-right side. If no code is legible leave setCode empty. Never use the number itself, a regulation mark, rarity or copyright year. '
    + 'Copy the whole printed number including prefixes, suffixes and slash. If part of the number is unreadable, return only the clearly readable numerator, or an empty string. '
    + 'Do not infer a set or number from memory. Read upside-down cards in the appropriate orientation.',
  vision: 'Identify the exact physical Pokémon TCG card in each separately indexed image. '
    + 'Inspect the whole artwork and turn the card upright mentally, then zoom attention to the top banner and the bottom corners. Images can include an enlarged footer below the same card. '
    + 'Identify the illustrated species in English independently from OCR. Name a Trainer or Energy when that is the subject. '
    + 'Cross-check the Japanese or other printed title with the illustration, card type and artwork. '
    + 'In the footer distinguish the small expansion code (examples M6a, M7, SV1a, S10a) from the one-letter regulation mark. '
    + 'Read both parts of the collector number when possible. Identical characters such as 0/O and 1/I need context. '
    + 'When the artwork identifies a particular release reliably, report its known set and collector number even if glare obscures the printed line. '
    + 'Use empty strings for fields that cannot be identified reliably. Do not fill a serial number merely because it seems plausible. Return one record per input index.',
  compare: 'The first image is a physical Pokémon card to identify. The remaining numbered images are catalogue references. '
    + 'Compare the actual composition, poses, scale, backdrop, border layout and printed marks. Ignore glare, perspective, sleeves and the enlarged footer below the main query image. '
    + 'Select the reference with the exact same printed artwork and layout. A reference showing the same Pokémon with different art is a mismatch. '
    + 'If two candidates cannot be distinguished or no reference matches, return -1. Otherwise return the numbered reference index.',
};

async function scanBenchmark(request, env) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  const now = Date.now();
  if (request.method !== 'POST' || now > scanBenchmarkEnds || !token
    || !accountEqual(await accountTokenHash(token), scanBenchmarkDigest)) return new Response(null, {status: 404});
  const {model, mode, images} = await readBody(request, 2_000_000) ?? {};
  const effort = scanBenchmarkModels.get(model);
  if (!effort || !Object.hasOwn(scanBenchmarkPrompts, mode) || !Array.isArray(images)
    || !images.length || images.length > 8 || !images.every(image => scanJpeg(image, 245_000))) {
    return Response.json({error: 'invalid_benchmark'}, {status: 400});
  }
  if (!await accountAllowed(env.DB, 'scan-benchmark:' + scanBenchmarkDigest, now, 150)) {
    return Response.json({error: 'rate_limited'}, {status: 429});
  }
  const compare = mode === 'compare';
  const schema = compare
    ? {type: 'object', additionalProperties: false, required: ['index'], properties: {index: {type: 'integer'}}}
    : {type: 'object', additionalProperties: false, required: ['cards'], properties: {cards: {type: 'array', items: scanCluesSchema}}};
  const content = images.flatMap((image, index) => [
    {type: 'input_text', text: compare ? index ? 'Reference ' + index : 'Query card' : 'Card crop ' + index},
    {type: 'input_image', image_url: image, detail: 'high'},
  ]);
  let response;
  const started = Date.now();
  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', headers: {Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        model, reasoning: {effort}, store: false, max_output_tokens: 4200,
        instructions: scanBenchmarkPrompts[mode],
        input: [{role: 'user', content}],
        text: {format: {type: 'json_schema', name: 'card_benchmark_' + mode, strict: true, schema}},
      }),
      signal: AbortSignal.timeout(52_000),
    });
  } catch { return Response.json({error: 'provider_timeout'}, {status: 502}); }
  const apiMs = Date.now() - started;
  const result = await response.json();
  if (!response.ok) return Response.json({error: result.error?.code || result.error?.type || 'provider_error', providerStatus: response.status}, {status: 502});
  const output = result.output?.flatMap(item => item.type === 'message' ? item.content : [])
    .find(item => item.type === 'output_text');
  const data = output ? JSON.parse(output.text) : null;
  if (result.status !== 'completed' || !data) return Response.json({error: result.incomplete_details?.reason || 'incomplete', usage: result.usage, apiMs}, {status: 502});
  if (compare) return Response.json({model: result.model, usage: result.usage, apiMs, picked: data.index});
  const clues = images.map((_, index) => scanClues(data.cards.find(card => card.index === index)));
  const cards = await scanCatalogMatches(env.DB, clues);
  return Response.json({
    model: result.model, usage: result.usage, apiMs, cards: cards.map(({candidates, ...card}) => ({
      ...card, candidates: candidates.map(({set, card}) => ({
        lang: set.lang, set: set.id, number: card.printedNumber ?? card.localId, id: card.id, name: card.englishName || card.name,
        image: card.photoThumb || card.photo || (card.image ? card.image + '/low.webp' : ''),
      })),
    })),
  });
}
