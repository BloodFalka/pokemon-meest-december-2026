const misplacedTripletBeatCodes = new Set([
  'CSA', 'CS1A', 'CS1B', 'CS1.5', 'CS2A', 'CS2B', 'CS2.5',
  'CS3A', 'CS3B', 'CS3D', 'CS3.5', 'CS4', 'CS4A', 'CS4B', 'CS4DA',
]);
const englishPrintingGroups = new Set(['wp', 'jumbo', 'rc']);

// The old indexes duplicated these sets or assigned them to a different region.
const japaneseSetAliases: Record<string, string> = {SM1p: 'SM1+', SM2p: 'sm2+', 'SM4+': 'SM4p', SM5p: 'SM5+'};
const simplifiedSetAliases: Record<string, string> = {
  csm1a: 'CSM1aC', csm1b: 'CSM1bC', csm1c: 'CSM1cC', 'csm1.5': 'CSM1.5C',
  csm2a: 'CSM2aC', csm2b: 'CSM2bC', csm2c: 'CSM2cC', 'csm2.5': 'CSM2.5C',
};
const taiwaneseSets = ['SV7', 'SV7a', 'SV8', 'SV8a', 'SV9', 'SV9a', 'SV10'];
export const retiredCatalogSetIds: Record<string, readonly string[]> = {
  ja: Object.keys(japaneseSetAliases),
  'zh-cn': [...Object.keys(simplifiedSetAliases), ...taiwaneseSets],
};

export function omittedCatalogSet(language: string, id: string) {
  if (retiredCatalogSetIds[language]?.includes(id)) return true;
  if (language === 'ja' || language === 'zh-tw') return misplacedTripletBeatCodes.has(id.toUpperCase());
  return language === 'en' && englishPrintingGroups.has(id.toLowerCase());
}

export function catalogSetDestination(language: string, id: string) {
  if (language === 'ja' && Object.hasOwn(japaneseSetAliases, id)) return japaneseSetAliases[id];
  if (language === 'zh-cn' && Object.hasOwn(simplifiedSetAliases, id)) return simplifiedSetAliases[id];
  // Radiant Collection is a numbered subset of Legendary Treasures.
  return language === 'en' && id.toLowerCase() === 'rc' ? 'bw11' : id;
}
