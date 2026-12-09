const misplacedTripletBeatCodes = new Set([
  'CSA', 'CS1A', 'CS1B', 'CS1.5', 'CS2A', 'CS2B', 'CS2.5',
  'CS3A', 'CS3B', 'CS3D', 'CS3.5', 'CS4', 'CS4A', 'CS4B', 'CS4DA',
]);
const englishPrintingGroups = new Set(['wp', 'jumbo', 'rc']);

export function omittedCatalogSet(language: string, id: string) {
  if (language === 'ja' || language === 'zh-tw') return misplacedTripletBeatCodes.has(id.toUpperCase());
  return language === 'en' && englishPrintingGroups.has(id.toLowerCase());
}

export function catalogSetDestination(language: string, id: string) {
  // Radiant Collection is a numbered subset of Legendary Treasures.
  return language === 'en' && id.toLowerCase() === 'rc' ? 'bw11' : id;
}
