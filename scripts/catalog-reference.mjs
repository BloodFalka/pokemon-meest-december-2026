// Source IDs for printings whose localized title or catalog code differs.
// Keep these edition-specific. Some TCGdex Chinese placeholders repeat the
// same title across unrelated sets, including in other language indexes.
export const referenceAliases = {
  en: {
    '2011bw': 'M11',
    '2014xy': 'M14',
    '2017sm': 'M17',
    '2021swsh': 'M21',
    '2022swsh': 'M22',
    '2023sv': 'M23',
    '30th': '30C',
    '30th-c': '30C',
    bwp: 'PR-BLW',
    ex1: 'RS',
    ex2: 'SS',
    ex3: 'DR',
    ex4: 'MA',
    ex5: 'HL',
    ex6: 'RG',
    ex7: 'TRR',
    ex8: 'DX',
    ex9: 'EM',
    ex10: 'UF',
    ex11: 'DS',
    ex12: 'LM',
    ex13: 'HP',
    ex14: 'CG',
    ex15: 'DF',
    ex16: 'PK',
    fut2020: 'FUT20',
    g1: 'GEN',
    me01: 'MEG',
    'swsh10.5': 'PGO',
    xy1: 'XY',
    exu: 'UF',
    mee: 'MEE',
    mep: 'MEP',
    mfb: 'my-first-battle',
    miscp: 'MP',
    'sv03.5': 'MEW',
    sve: 'SVE',
    svp: 'PR-SV',
  },
  ja: {
    PMCG1: 'expansion-pack-base-set',
    PMCG5: 'leader-s-stadium-gym-heroes',
    PMCG6: 'challenge-from-the-darkness-gym-challenge',
    VS1: 'VS',
    web1: 'pokemon-web',
    E1: 'expedition-expansion',
    ADV1: 'adv-expansion-pack',
    ADV4: 'magma-vs-aqua-two-ambitions',
    XY11b: 'cruel-traitor',
    SM1p: 'SM1+',
    SM2p: 'SM2+',
    SM5p: 'SM5+',
  },
  'zh-cn': {
    csm1a: 'CSM1aC',
    csm1b: 'CSM1bC',
    csm1c: 'CSM1cC',
    'csm1.5': 'CSM1.5C',
    csm2a: 'CSM2aC',
    csm2b: 'CSM2bC',
    csm2c: 'CSM2cC',
    'csm2.5': 'CSM2.5C',
  },
};

// These older English checklists show a named subset of the CardCorpus release.
export const referenceSubsets = {en: new Set(['exu', '30th-c'])};

// The second set of Mega Evolution Energies is filed under 30th Celebration
// in CardCorpus while retaining its MEE card numbers.
export const extraReferenceSetIds = { en: { mee: ['30C'] } };

// These reprints keep their original printed collector number. TCGdex uses
// a new sequential ID instead, including for the two halves of the LEGEND.
// https://tcg.pokemon.com/en-us/galleries/30th-celebration/
const anniversaryReprints = [
  ['Charizard', '4/102'],
  ['Delcatty', '5/109'],
  ['Metagross', '11/113'],
  ['Genesect EX', '11/101'],
  ['Misty', '18/132'],
  ['Dark Tyranitar', '19/109'],
  ['Sneasel', '25/111'],
  ['Pikachu & Zekrom GX', '33/181'],
  ['Greninja BREAK', '41/122'],
  ['Uxie', '43/146'],
  ['Crobat G', '47/127'],
  ['Raikou', '050/185'],
  ['Buzzwole GX', '57/111'],
  ['Pikachu', '58/102'],
  ["Erika's Jigglypuff", '69/132'],
  ['Rayquaza EX', '85/124'],
  ['Solgaleo GX', '89/149'],
  ['Gengar', '94/102'],
  ['Darkrai & Cresselia LEGEND', '99/102'],
  ['Darkrai & Cresselia LEGEND', '100/102'],
  ['N', '101/101'],
  ['Palkia', '106/106'],
  ['M Gardevoir EX', '106/160'],
  ['Shining Celebi', '106/105'],
  ['Scizor ex', '108/115'],
  ['Mew VMAX', '114/264'],
  ['Arceus VSTAR', '123/172'],
  ['Zacian V', '138/202'],
  ['Lugia', '149/147'],
  ['Magikarp', '203/193'],
];
const anniversaryByNumber = new Map(anniversaryReprints.map(([name, number]) => [number, name]));

export function normalReferenceName(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\p{Punctuation}\s]/gu, '');
}

export function referenceCardKey(card, { language, setId, reference = false }) {
  const rawNumber = String(card.localId ?? '').normalize('NFKC').trim().toUpperCase();
  const number = rawNumber.replace(/^([A-Z]*)0+(?=\d+$)/, '$1');
  let name = normalReferenceName(card.name);
  if (!name) return undefined;

  // Some Chinese checklists put display brackets around the trainer's name.
  if (language === 'zh-cn' || language === 'zh-tw') name = name.replace(/[<>]/g, '');

  if (language === 'ja' && setId === 'M7' && !reference) {
    if (number === '78' && name === 'fightarena') name = 'fightingarena';
    if (number === '107' && name === 'magneticmetalenergy') name = 'magneticmenergy';
  }

  if (language === 'en') {
    if (setId === '30th-c') {
      if (reference) {
        const printed = card.printedNumber;
        const expected = anniversaryByNumber.get(printed);
        // CardCorpus includes these suffixes exactly as printed.
        const species = printed === '11/113' ? name.replace(/δ$/, '')
          : printed === '106/106' ? name.replace(/lvx$/, '') : name;
        return expected && species === normalReferenceName(expected) ? printed : undefined;
      }
      const reprint = /^\d+$/.test(number) ? anniversaryReprints[Number(number) - 1] : undefined;
      return reprint && name === normalReferenceName(reprint[0]) ? reprint[1] : undefined;
    }

    // CardCorpus gives these eight energy types their printed “Basic” name.
    const energy = /^(?:basic)?((?:grass|fire|water|lightning|psychic|fighting|darkness|metal)energy)$/.exec(name);
    if (energy && ['mfb', 'mee', 'sve'].includes(setId)) name = energy[1];

    // My First Battle cards and Ancient Mew have no printed collector number.
    // The caller rejects any name repeated within the corresponding source.
    if (setId === 'mfb' || (setId === 'miscp' && name === 'ancientmew')) {
      return reference && card.printedNumber ? undefined : name;
    }

    if (setId === 'mee' && (!energy || !/^(?:[1-9]|1[0-6])$/.test(number))) return undefined;
    if (setId === 'exu' && number === '%3F') return '?|' + name;

    // The oversized promo scans are filed under the literal printed "No. 500".
    if (setId === 'svp' && name === 'terapagosfriends' && rawNumber === 'NO. 500') return '500|' + name;
    if (setId === 'mep' && name === 'pikachuatthemuseum'
      && (rawNumber === 'MUSEUM' || rawNumber === 'NO. 500')) return '500|' + name;
  }

  return number ? number + '|' + name : undefined;
}
