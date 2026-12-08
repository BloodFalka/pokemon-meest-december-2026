"use strict";

const collection = window.pokemonCollection;
const photos = window.cardPhotos ?? {};
const ownership = window.cardOwnership;
const lotEntries = Object.entries(collection.lots);
const sortControl = document.querySelector("#sort");
const state = { view: "cards", status: "all", owner:ownership.initialView, sort: sortControl.value, query: "" };
const listing = document.querySelector("#listing");
const photoDialog = document.querySelector("#photo-dialog");
const currency = new Intl.NumberFormat("uk-UA", { style: "currency", currency: "USD" });
const perCard = new Intl.NumberFormat("uk-UA", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4,
});
const byName = (value) => String(value ?? "").normalize("NFKC").toLowerCase();
const photoKey = ({set, number, name}) => set + " " + (number ?? name);
const paidPendingLabel = "Оплачено · очікує викупу";
const isPending = (lot) => ["Замовлення в закупівлі", "Очікує оплати", paidPendingLabel].includes(lot.status);
const canAllocate = () => state.owner === "all" || state.owner === "free";
const cardRows = consolidateCards(collection.rows);

function consolidateCards(rows) {
  const standalone = new Map();
  const result = [];
  for (const row of rows) {
    if (row.grouped) {
      result.push(row);
      continue;
    }
    const key = photoKey(row) + "|" + row.variant;
    const existing = standalone.get(key);
    if (existing) {
      existing.lots.push(...row.lots);
      existing.quantity += row.quantity;
    } else {
      const card = {...row, lots:[...row.lots]};
      standalone.set(key,card);
      result.push(card);
    }
  }
  return result;
}

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

function cardTitle(tag, name, copies) {
  const title = element(tag,"",name);
  if (copies > 1) title.append(" ",element("span","copy-count","×"+copies));
  return title;
}

function ownerControls(keys, label, scope) {
  const row = element("div","owner-actions");
  const {max,anton,free} = ownership.counts(keys);
  const counts = {max,anton};
  row.setAttribute("role","group");
  row.setAttribute("aria-label","Розподіл " + label);
  for (const [person,name] of Object.entries(ownership.people)) {
    const group = element("div","owner-person "+person);
    const add = element("button","owner-add",name+(counts[person] ? " "+counts[person] : " +"));
    add.type = "button";
    add.disabled = !free || !ownership.isEditable();
    add.setAttribute("aria-label","Додати "+label+" для "+name);
    add.dataset.ownerAction = scope + "|" + label + "|" + person + "|1";
    add.addEventListener("click",()=>allocate(keys,person,1));
    group.append(add);
    if (counts[person]) {
      const remove = element("button","owner-remove","−");
      remove.type = "button";
      remove.disabled = !ownership.isEditable();
      remove.setAttribute("aria-label","Зняти одну копію "+label+" для "+name);
      remove.dataset.ownerAction = scope + "|" + label + "|" + person + "|-1";
      remove.addEventListener("click",()=>allocate(keys,person,-1));
      group.append(remove);
    }
    row.append(group);
  }
  return row;
}

function rerenderAllocation(focusKey = document.activeElement?.dataset.ownerAction, delta) {
  const scroll = window.scrollY;
  render();
  if (focusKey) {
    const buttons = [...listing.querySelectorAll("button[data-owner-action]:enabled")];
    const replacement = buttons.find((button)=>button.dataset.ownerAction === focusKey)
      ?? buttons.find((button)=>button.dataset.ownerAction === focusKey.replace(/\|(-?1)$/,"|"+(-delta)));
    replacement?.focus({preventScroll:true});
  }
  window.scrollTo(0,scroll);
}

async function allocate(keys, person, delta) {
  const focusKey = document.activeElement?.dataset.ownerAction;
  if (await ownership.change(keys,person,delta)) rerenderAllocation(focusKey,delta);
}

function mercariLink(lot) {
  const link = element("a", "", "Оголошення Mercari");
  link.href = lot.link;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function photoButton(url, label, className = "", fallback) {
  const button = element("button", "thumbnail " + className);
  button.type = "button";
  button.setAttribute("aria-label", label);
  const img = element("img");
  img.src = url;
  img.alt = label;
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  let displayedUrl = url;
  img.addEventListener("error", () => {
    if (fallback && displayedUrl !== fallback) {
      displayedUrl = fallback;
      img.src = fallback;
      img.alt = "Фото відповідного лота Mercari";
      button.classList.replace("card-art","lot-art");
      button.setAttribute("aria-label",img.alt);
      return;
    }
    img.remove();
    button.textContent = "Фото недоступне";
    button.classList.add("missing");
    button.disabled = true;
  });
  button.append(img);
  button.addEventListener("click", () => {
    const largePhoto = document.querySelector("#large-photo");
    largePhoto.src = displayedUrl;
    largePhoto.alt = img.alt;
    document.querySelector("#photo-caption").textContent = img.alt;
    photoDialog.showModal();
  });
  return button;
}

photoDialog.addEventListener("click", (event) => {
  if (event.target === photoDialog) photoDialog.close();
});

function cardIdentity(card) {
  const name = element("div","included-name");
  const image = photos[photoKey(card)];
  if (image) name.append(photoButton(image.url,"Зображення карти "+card.name+(card.number ? " "+card.number : ""),"thumb-small card-art"));
  const copy = element("div");
  copy.append(cardTitle("strong",card.name,card.qty),element("span","card-number",card.set+" "+(card.number ?? "без номера")));
  name.append(copy);
  return name;
}

function listOfCards(cards, label, className, section) {
  const details = element("details", className);
  details.dataset.section = section;
  details.append(element("summary", "", label));
  const hasPrices = cards.some((card) => card.prices);
  const list = element("ul", "included" + (hasPrices ? " set-included" : ""));
  if (hasPrices) {
    list.tabIndex = 0;
    list.setAttribute("aria-label","Карти в наборі з цінами за штуку");
  }
  for (const card of cards) {
    const row = element("li");
    row.append(cardIdentity(card));
    const counter = element("div","included-cost");
    counter.append(element("strong","",card.qty+" шт."));
    if (card.prices) counter.append(element("span","",card.prices.map((price) => perCard.format(price)).join(" + ")+" / карта"));
    row.append(counter);
    if (canAllocate()) row.append(ownerControls(card.stock,card.name,section+photoKey(card)));
    list.append(row);
  }
  details.append(list);
  return details;
}

function lotContents(lot, section) {
  return listOfCards(lot.cards,"Склад лота","lot-cards",section);
}

function cardsInSet(lots, viewedLots) {
  const cards = new Map();
  for (const {id} of lots) {
    const lot = viewedLots.get(id);
    for (const card of lot.cards) {
      const key = photoKey(card);
      if (!cards.has(key)) cards.set(key,{...card,qty:0,prices:[],stock:[]});
      const item = cards.get(key);
      item.qty += card.qty;
      item.prices.push(lot.unit);
      item.stock.push(...card.stock);
    }
  }
  return [...cards.values()];
}

function lotPanel(lot, quantity, showContents, section) {
  const panel = element("article", "lot");
  panel.append(photoButton(lot.photo, "Фото Mercari — " + lot.title,"lot-art"));
  const copy = element("div","lot-copy");
  copy.append(element("h3", "", lot.title),
    element("p", "status" + (isPending(lot) ? " pending" : ""), lot.day + " грудня · " + lot.status),
    element("p", "", lot.quantity + " карт · " + currency.format(lot.amount)),
    mercariLink(lot));
  if (quantity !== lot.quantity) copy.append(element("p", "", "У цьому рядку " + quantity + " шт."));
  if (lot.note) copy.append(element("p", "", lot.note));
  panel.append(copy);
  if (showContents) panel.append(lotContents(lot,section));
  return panel;
}

function dateSpan(lots) {
  const days = lots.map(({id}) => collection.lots[id].day);
  return { first: Math.min(...days), last: Math.max(...days) };
}

function cardEntry(row, viewedLots) {
  const entry = element("article", "entry" + (row.pending ? " is-pending" : ""));
  const head = element("div", "entry-head");
  const firstLot = collection.lots[row.lots[0].id];
  const context = "card|" + photoKey(row) + "|" + row.pending;
  const cardPhoto = photos[photoKey(row)];
  head.append(photoButton(
    cardPhoto?.url ?? firstLot.photo,
    cardPhoto ? "Зображення карти " + row.name + " " + row.number : "Фото лота Mercari — " + firstLot.title,
    "thumb-main " + (cardPhoto ? "card-art" : "lot-art"),
    firstLot.photo,
  ));
  const copy = element("div","entry-copy");
  const setCards = row.grouped ? cardsInSet(row.lots,viewedLots) : null;
  const copies = setCards
    ? (row.quantity === row.fullQuantity && setCards.every(({qty})=>qty === 2) ? 2 : 1)
    : row.quantity;
  copy.append(cardTitle("h2",row.name,copies));
  const meta = element("p", "meta");
  const {first,last} = dateSpan(row.lots);
  const date = first === last ? last + " грудня" : first + "–" + last + " грудня";
  const variant = row.grouped && row.quantity !== row.fullQuantity ? row.quantity+" із "+row.fullQuantity+" карт набору" : row.variant;
  meta.append(element("span","edition",row.set), element("span","",row.number ?? "Без номера"),
    element("span","",variant),element("span","entry-date",date));
  copy.append(meta);
  const actions = element("div","lot-actions");
  const pending = row.lots.filter(({id})=>isPending(collection.lots[id]));
  if (pending.length < row.lots.length) {
    const waitingAtWarehouse = row.lots.every(({id})=>collection.lots[id].status === "Очікується на складі");
    actions.append(element("span","status",waitingAtWarehouse ? "Очікується на складі" : "Викуплено"));
  }
  const unpaid = pending.filter(({id})=>collection.lots[id].status === "Очікує оплати");
  const paidPending = pending.filter(({id})=>collection.lots[id].status === paidPendingLabel);
  if (unpaid.length) actions.append(element("span","status pending","Очікує оплати"));
  if (paidPending.length) actions.append(element("span","status pending",paidPendingLabel));
  if (pending.length > unpaid.length + paidPending.length) actions.append(element("span","status pending","У закупівлі"));
  if (row.lots.length === 1) actions.append(mercariLink(firstLot));
  copy.append(actions);
  if (!row.grouped && canAllocate()) {
    const keys = row.lots.map(({id})=>ownership.key(id,row));
    copy.append(ownerControls(keys,row.name,context));
  }
  const cost = element("div", "line-cost");
  cost.append(element("strong","",currency.format(row.amount)), element("span","quantity",row.quantity+" шт."));
  if (row.quantity > 1) {
    const prices = element("span","unit");
    for (const [index,{id,quantity}] of row.lots.entries()) {
      const lot = collection.lots[id];
      const unit = perCard.format(lot.unit);
      if (index) prices.append(" + ");
      prices.append(element("span",isPending(lot) ? "pending-price" : "",
        row.grouped || quantity === 1 ? unit : quantity + " × " + unit));
    }
    prices.append(" / карта");
    cost.append(prices);
  }
  head.append(copy,cost);
  const detail = element("details","details-section");
  detail.dataset.section = context + "|lots";
  const detailLabel = row.lots.length > 1 ? "Лоти Mercari ("+row.lots.length+")"
    : row.grouped ? "Фото й оголошення Mercari" : "Фото й склад лота";
  detail.append(element("summary","",detailLabel));
  const lots = element("div","lot-list");
  for (const {id,quantity} of row.lots) lots.append(lotPanel(viewedLots.get(id),quantity,!row.grouped,context+"|"+id));
  detail.append(lots);
  entry.append(head);
  if (setCards) entry.append(listOfCards(setCards,"Карти в наборі ("+setCards.length+")","details-section",context+"|set"));
  entry.append(detail);
  return entry;
}

function lotEntry(id, lot) {
  const pending = isPending(lot);
  const entry = element("article","entry lot-entry" + (pending ? " is-pending" : ""));
  const head = element("div","entry-head");
  head.append(photoButton(lot.photo,"Фото Mercari — " + lot.title,"thumb-main lot-art"));
  const copy = element("div","entry-copy");
  copy.append(element("h2","",lot.title),
    element("p","meta",lot.day+" грудня"),
    element("span","status"+(pending?" pending":""),lot.status));
  const actions = element("div","lot-actions");
  actions.append(mercariLink(lot));
  copy.append(actions);
  const cost = element("div","line-cost");
  cost.append(element("strong","",currency.format(lot.amount)), element("span","quantity",lot.quantity+" шт."),
    element("span","unit",perCard.format(lot.unit)+" / карта"));
  head.append(copy,cost);
  const detail = lotContents(lot,"lot|"+id);
  detail.className = "details-section";
  entry.append(head,detail);
  return entry;
}

function matches(terms) {
  const text = byName(terms.join(" "));
  return state.query.split(/\s+/).every((term) => text.includes(term));
}

function sorted(items, amount, date) {
  const comparators = {
    "price-high": (a,b) => amount(b)-amount(a),
    "price-low": (a,b) => amount(a)-amount(b),
    "date-new": (a,b) => date(b)-date(a),
    "date-old": (a,b) => date(a)-date(b),
  };
  const compare = comparators[state.sort];
  return compare ? [...items].sort(compare) : items;
}

function viewedLot(id, lot) {
  const cards = lot.cards.map((card)=>{
    const stock = [ownership.key(id,card)];
    return {...card,stock,qty:ownership.quantity(stock,state.owner)};
  }).filter(({qty})=>qty>0);
  const quantity = cards.reduce((sum,card)=>sum+card.qty,0);
  return {...lot,cards,quantity,amount:quantity*lot.unit};
}

function viewedRow(row, lots) {
  const refs = row.lots.map(({id})=>{
    const lot = lots.get(id);
    if (!lot) return {id,quantity:0};
    const quantity = row.grouped ? lot.quantity : lot.cards.find((card)=>photoKey(card) === photoKey(row))?.qty ?? 0;
    return {id,quantity};
  }).filter(({quantity})=>quantity>0);
  return {...row,lots:refs,fullQuantity:row.quantity,
    pending:refs.every(({id})=>isPending(lots.get(id))),
    quantity:refs.reduce((sum,{quantity})=>sum+quantity,0),
    amount:refs.reduce((sum,{id,quantity})=>sum+quantity*lots.get(id).unit,0)};
}

function render() {
  const open = new Map([...listing.querySelectorAll("details[open][data-section]")]
    .map((detail)=>[detail.dataset.section, detail.querySelector(":scope > .included")?.scrollTop ?? 0]));
  const projected = new Map(lotEntries.map(([id,lot])=>[id,viewedLot(id,lot)]));
  const visible = new Map([...projected].filter(([,lot])=>
    state.status === "all" || isPending(lot) === (state.status === "pending")));
  let shown;
  const results = document.createDocumentFragment();
  if (state.view === "cards") {
    shown = cardRows.map((row)=>viewedRow(row,visible)).filter((row) => row.quantity && matches([
      row.name,row.set,row.number,row.variant,
      ...(row.grouped ? row.lots.flatMap(({id}) => visible.get(id).cards.flatMap((card) => [card.name,card.number])) : []),
    ]));
    for (const row of sorted(shown,(row)=>row.amount,(row)=>dateSpan(row.lots).last)) results.append(cardEntry(row,visible));
  } else {
    shown = [...visible].filter(([,lot])=>lot.quantity && matches([
      lot.title,...lot.cards.flatMap((card)=>[card.set,card.number,card.name]),
    ]));
    for (const [id,lot] of sorted(shown,([,lot])=>lot.amount,([,lot])=>lot.day)) results.append(lotEntry(id,lot));
  }
  if (!shown.length) results.append(element("p","empty","За цими умовами карт не знайдено."));
  for (const detail of results.querySelectorAll("details[data-section]")) detail.open = open.has(detail.dataset.section);
  listing.replaceChildren(results);
  for (const detail of listing.querySelectorAll("details[open][data-section]")) {
    const list = detail.querySelector(":scope > .included");
    if (list) list.scrollTop = open.get(detail.dataset.section);
  }
  document.querySelector("#result-count").textContent = "Результатів " + shown.length;
  const {max,anton,free} = ownership.counts(ownership.totalKeys);
  document.querySelector("#owner-count").textContent = "Розподілено "+(max+anton)+" із "+(max+anton+free)+" карт";
  renderOverview([...projected.values()]);
}

function connectSwitch(attribute) {
  const buttons = [...document.querySelectorAll("[data-"+attribute+"]")];
  for (const button of buttons) {
    button.setAttribute("aria-pressed",String(state[attribute] === button.dataset[attribute]));
    button.addEventListener("click", () => {
      state[attribute] = button.dataset[attribute];
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      render();
    });
  }
}

function renderRarities(lots) {
  const rarities = new Map();
  const featured = ["AR","SAR","SR","CHR","RR","Промо"];
  const labels = new Map([
    ["AR","Art Rare"],["SAR","Special Art Rare"],["SR","Super Rare"],["CHR","Character Rare"],
    ["RR","Double Rare"],["C","Common"],["U","Uncommon"],["R","Rare"],
  ]);
  for (const lot of lots) {
    const state = isPending(lot) ? "pending" : "bought";
    for (const card of lot.cards) {
      if (!rarities.has(card.rarity)) rarities.set(card.rarity,{bought:0,pending:0});
      rarities.get(card.rarity)[state] += card.qty;
    }
  }
  const max = Math.max(...[...rarities.values()].map(({bought,pending})=>bought+pending),1);
  const other = [...rarities.keys()].filter((rarity)=>!featured.includes(rarity))
    .sort((a,b) => {
      const first = rarities.get(a);
      const second = rarities.get(b);
      return second.bought+second.pending-first.bought-first.pending;
    });
  for (const [id,list] of [["#rarity-grid",featured],["#rarity-other",other]]) {
    const grid = document.querySelector(id);
    grid.replaceChildren();
    for (const rarity of list) {
      const {bought,pending} = rarities.get(rarity) ?? {bought:0,pending:0};
      const row = element("li","rarity-tile");
      row.dataset.rarity = rarity;
      const heading = element("div","rarity-title");
      const label = element("span","rarity-label",rarity);
      if (labels.has(rarity)) label.title = labels.get(rarity);
      heading.append(label,element("strong","rarity-total",bought+pending));
      const bar = element("div","rarity-bar");
      bar.setAttribute("aria-hidden","true");
      for (const [color,n] of [["rarity-bought",bought],["rarity-pending",pending]]) {
        if (!n) continue;
        const marker = element("span",color);
        marker.style.width = 100*n/max+"%";
        bar.append(marker);
      }
      const split = element("span","rarity-split");
      if (bought) split.append(element("span","",bought+" викуплено"));
      if (pending) split.append(element("span","rarity-pending-text",pending+" у закупівлі"));
      row.append(heading,bar,split);
      grid.append(row);
    }
  }
}

connectSwitch("view");
connectSwitch("status");
connectSwitch("owner");
sortControl.addEventListener("change", ({target}) => {
  state.sort = target.value;
  render();
});
document.querySelector("#search").addEventListener("input", ({target}) => {
  state.query = byName(target.value).trim();
  render();
});

document.querySelector("#share-owners").addEventListener("click",async()=>{
  const href = ownership.link(state.owner);
  try {
    await navigator.clipboard.writeText(href);
    document.querySelector("#share-result").textContent = "Посилання скопійовано";
  } catch {
    const field = document.querySelector("#share-url");
    field.value = href;
    document.querySelector("#share-dialog").showModal();
    field.select();
  }
});

const syncStatus = document.querySelector("#sync-status");
const importOwners = document.querySelector("#import-owners");
if (ownership.shared) {
  syncStatus.hidden = false;
  importOwners.hidden = !ownership.canImport;
  document.querySelector("#share-owners").textContent = "Копіювати спільне посилання";
  ownership.startSync((message, changed) => {
    syncStatus.textContent = message;
    if (changed) rerenderAllocation();
  });
  importOwners.addEventListener("click", async () => {
    if (await ownership.importLocal()) {
      importOwners.hidden = true;
      rerenderAllocation();
    }
  });
} else {
  syncStatus.hidden = false;
  syncStatus.textContent = "Розподіл у цьому браузері";
}

function renderOverview(lots) {
  for (const [label,rows] of [
    ["bought",lots.filter((lot)=>!isPending(lot))],
    ["pending",lots.filter(isPending)],
    ["combined",lots],
  ]) {
    document.querySelector("#"+label+"-total").textContent = currency.format(rows.reduce((sum,row)=>sum+row.amount,0));
    document.querySelector("#"+label+"-cards").textContent = rows.reduce((sum,row)=>sum+row.quantity,0)+" карт";
  }
  renderRarities(lots);
}
render();
