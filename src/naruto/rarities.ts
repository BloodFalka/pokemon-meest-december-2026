type Tone = 'stone' | 'green' | 'blue' | 'teal' | 'violet' | 'pink' | 'amber' | 'red' | 'silver';
type RarityInfo = {label: string; detail: string; tone: Tone; rank: number};
const definitions: Record<string, RarityInfo> = {
  R: {label: 'Базова', detail: 'Основні карти випуску. Старі хвилі також мають версії без фольги.', tone: 'stone', rank: 0},
  SR: {label: 'Додаткова базова', detail: 'Окрема базова серія, часто з фольгою.', tone: 'green', rank: 1},
  SSR: {label: 'Вища базова', detail: 'Рідкісніша серія базових карт із виразнішим оформленням.', tone: 'blue', rank: 2},
  TR: {label: 'Прозора', detail: 'Прозора карта з чібі-ілюстрацією у випусках Tier 3.', tone: 'teal', rank: 2},
  TGR: {label: 'Золота прозора', detail: 'Рідкісніша прозора карта Tier 3 із золотими акцентами.', tone: 'amber', rank: 4},
  HR: {label: 'Голографічна', detail: 'Голографічна серія. Частина карт має лентикулярний ефект зміни зображення.', tone: 'teal', rank: 3},
  ZR: {label: 'Карта сцен', detail: 'Серія сюжетних ілюстрацій зі старих хвиль Tier 2.', tone: 'violet', rank: 4},
  UR: {label: 'Ультрарідкісна', detail: 'Підвищена рідкість із власною серією ілюстрацій.', tone: 'violet', rank: 4},
  OR: {label: 'Додаткова ілюстрація', detail: 'Рідкісна ілюстраційна серія у ранніх хвилях і деяких подарункових випусках.', tone: 'violet', rank: 5},
  AR: {label: 'Художня серія', detail: 'Карти з окремими ілюстраціями. Стиль і частота появи залежать від хвилі.', tone: 'pink', rank: 5},
  'SLR+': {label: 'Світла SLR', detail: 'Світлий варіант парної серії Shadow Light Rare у ранньому Tier 4.', tone: 'silver', rank: 5},
  'SLR-': {label: 'Темна SLR', detail: 'Темний варіант парної серії Shadow Light Rare у ранньому Tier 4.', tone: 'violet', rank: 5},
  PTR: {label: 'Постерна серія', detail: 'Ілюстрації у форматі постера. У різних випусках код також підписують Platinum Rare.', tone: 'silver', rank: 3},
  PU: {label: 'Альтернативний світ', detail: 'Ілюстрації персонажів в альтернативних образах у новіших хвилях Tier 4.', tone: 'pink', rank: 5},
  SP: {label: 'Спеціальна ілюстрація', detail: 'Висока рідкість із власними сюжетами. Деякі SP доступні лише в EX-паках.', tone: 'amber', rank: 7},
  MR: {label: 'Колекційна ілюстрація', detail: 'Висока рідкість. У T2W8 до неї належать карти із серії таро, в інших хвилях теми відрізняються.', tone: 'amber', rank: 7},
  CP: {label: 'Ексклюзив Cloud Box', detail: 'Золоті карти, що випускалися для Tier 2.5 Cloud Box.', tone: 'amber', rank: 7},
  GP: {label: 'Ексклюзив Tier 1', detail: 'Колекційна серія зі старших хвиль Tier 1.', tone: 'amber', rank: 7},
  CR: {label: 'Рідкісна серія Tier 2', detail: 'Один із головних рідкісних типів Tier 2. Окремі CR також є в Youth Scroll.', tone: 'red', rank: 8},
  NR: {label: 'Ексклюзив Tier 3', detail: 'Одна з найрідкісніших серій у хвилях Tier 3, де вона представлена.', tone: 'red', rank: 8},
  BP: {label: 'Висока рідкість', detail: 'Рідкісна художня серія, переважно в Tier 4. Окремі випуски мають нумеровані карти.', tone: 'red', rank: 8},
  SE: {label: 'Лімітована серія', detail: 'Один із головних лімітованих типів. Тираж залежить від конкретної карти й хвилі.', tone: 'red', rank: 10},
  ASP: {label: 'Спеціальна серія T4W8', detail: 'Висока рідкість T4W8 з окремим рідкіснішим паралельним варіантом ◇ASP.', tone: 'red', rank: 8},
  XR: {label: 'Рідкісна Ninja Age', detail: 'Висока колекційна рідкість Ninja Age. Деякі варіанти мають індивідуальну нумерацію.', tone: 'red', rank: 9},
  QR: {label: 'Чібі Ninja Age', detail: 'Лімітована серія чібі-ілюстрацій Ninja Age, зокрема карти з індивідуальною нумерацією.', tone: 'red', rank: 9},
  PR: {label: 'Промо', detail: 'Промокарти з акцій, комплектів і спеціальних роздач. Частота появи залежить від конкретної акції.', tone: 'pink', rank: 6},
  LR: {label: 'Промо блістерів', detail: 'Карти, що супроводжували блістерні випуски Tier 3 і Tier 4.', tone: 'pink', rank: 6},
  BR: {label: 'Карта зі значком', detail: 'Карта з набору значків Will of Fire Badge.', tone: 'teal', rank: 6},
  XP: {label: 'Карта з фігуркою', detail: 'Карта з мініфігуркою Burning Will. У каталозі є дві серії.', tone: 'teal', rank: 6},
  H: {label: 'Heroes’ Saga', detail: 'Один із п’яти варіантів серії Goketsu Monogatari, що продавалися з акриловим тримачем.', tone: 'silver', rank: 6},
  SCR: {label: 'Ексклюзив Youth Scroll', detail: 'Спеціальна рідкість подарункового Youth Scroll.', tone: 'amber', rank: 8},
  PUR: {label: 'Ексклюзив The Live', detail: 'Окрема вища серія подарункового випуску The Live.', tone: 'amber', rank: 7},
  'SV-G': {label: 'Золотий SV', detail: 'Золотий варіант SV у подарункових Heaven & Earth Scroll та New Years.', tone: 'amber', rank: 7},
  'SV-S': {label: 'Срібний SV', detail: 'Срібний варіант SV у подарункових Heaven & Earth Scroll та New Years.', tone: 'silver', rank: 7},
  '20th': {label: 'Ювілейна', detail: 'Комеморативна карта до 20-річчя Naruto з T4W4.', tone: 'amber', rank: 8},
};
const unknown: RarityInfo = {label: 'Каталожний код', detail: 'Окремий тип карти цього випуску.', tone: 'stone', rank: 0};

export function narutoRarity(code: string): RarityInfo {
  const diamond = code.startsWith('◇');
  const base = diamond ? code.slice(1) : code;
  const series = base.startsWith('CC-') ? 'Ninja Age' : base.startsWith('SS-') ? 'подарункові Scroll' : '';
  const info = definitions[series ? base.slice(3) : base] ?? unknown;
  if (!series && !diamond) return info;
  return {
    label: diamond ? 'Паралельна · ' + info.label.toLowerCase() : info.label,
    detail: [diamond ? 'Паралель із позначкою ◇.' : '', series ? 'Лінійка ' + series + '.' : '', info.detail].filter(Boolean).join(' '),
    tone: diamond ? 'silver' : info.tone,
    rank: info.rank + (diamond ? 2 : 0),
  };
}

export function rarityPresence(rank: number) {
  if (rank >= 10) return 'Найвища для цієї лінійки';
  if (rank >= 7) return 'Висока рідкість';
  if (rank >= 4) return 'Колекційна рідкість';
  if (rank >= 2) return 'Підвищена рідкість';
  return 'Базова серія';
}
