"use strict";

const collection = window.pokemonCollection;
const photos = window.cardPhotos ?? {};
const loadedThumbnails = new Set();
const ownership = window.cardOwnership;
const lotEntries = Object.entries(collection.lots);
const sortControl = document.querySelector("#sort");
const initialFilters = {status:"all", owner:"all", sort:sortControl.value, query:"", rarity:""};
const state = {view:"cards", ...initialFilters};
const searchInput = document.querySelector("#search");
const catalogControls = document.querySelector("#catalog-controls");
const rarityChip = document.querySelector("#active-rarity");
const resetFilters = document.querySelector("#reset-filters");
const listing = document.querySelector("#listing");
const setDialog = document.querySelector("#set-dialog");
const currency = new Intl.NumberFormat("uk-UA", { style: "currency", currency: "USD" });
const perCard = new Intl.NumberFormat("uk-UA", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4,
});
const byName = (value) => String(value ?? "").normalize("NFKC").toLowerCase();
const photoKey = ({set, number, name}) => set + " " + (number ?? name);
const cardEntryKey = (row) => "card|" + photoKey(row) + "|" + row.variant;
const paidPendingLabel = "Оплачено · очікує викупу";
const isPending = (lot) => ["Замовлення в закупівлі", "Очікує оплати", paidPendingLabel].includes(lot.status);
const showOwnerDetails = () => ownership.isReady() && (state.owner === "all" || state.owner === "free");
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
    if (!ownership.isEditable()) {
      if (counts[person]) {
        group.append(element("span","owner-badge",name+" "+counts[person]));
        row.append(group);
      }
      continue;
    }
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
  const activeList = document.activeElement?.closest(".included");
  render({keepOrder:true});
  if (focusKey) {
    const buttons = [...listing.querySelectorAll("button[data-owner-action]:enabled")];
    const replacement = buttons.find((button)=>button.dataset.ownerAction === focusKey)
      ?? buttons.find((button)=>button.dataset.ownerAction === focusKey.replace(/\|(-?1)$/,"|"+(-delta)));
    (replacement ?? (activeList?.isConnected && activeList))?.focus?.({preventScroll:true});
  }
}

async function allocate(keys, person, delta) {
  const focusKey = document.activeElement?.dataset.ownerAction;
  if (await ownership.change(keys,person,delta)) rerenderAllocation(focusKey,delta);
}

function keysInLots(ids) {
  return ids.flatMap((id)=>collection.lots[id].cards.map((card)=>ownership.key(id,card)));
}

function setControls(ids, scope, label) {
  const keys = keysInLots(ids);
  if (!ownership.isEditable()) return ownerControls(keys,label,scope);
  const {max,anton,free} = ownership.counts(keys);
  const total = max + anton + free;
  const group = element("div","set-actions owner-actions");
  group.setAttribute("role","group");
  group.setAttribute("aria-label","Розподіл усього набору " + label);
  group.append(element("span","set-action-label","Увесь набір · " + total + " шт."));
  for (const [person,recipient] of [["max","Максу"],["anton","Антону"]]) {
    const reassigned = person === "max" ? anton : max;
    const wrap = element("div","owner-person " + person);
    const button = element("button","owner-add",recipient);
    button.type = "button";
    button.disabled = !ownership.isEditable() || (free + reassigned === 0);
    button.dataset.ownerAction = scope + "|set|" + person;
    button.setAttribute("aria-label","Передати весь набір " + recipient + " · " + label);
    button.addEventListener("click",async()=>{
      const action = ownership.setAction(keys,person);
      if (reassigned) {
        setDialog.returnValue = "cancel";
        setDialog.querySelector('[value="remaining"]').hidden = !free;
        setDialog.querySelector("#set-description").textContent = label + " · " + total + " шт. "
          + "Передати " + recipient + ", включно з " + reassigned + " шт., закріпленими за іншим власником?";
        const answer = new Promise((resolve)=>setDialog.addEventListener("close",()=>{
          resolve(setDialog.returnValue);
        },{once:true}));
        setDialog.showModal();
        const choice = await answer;
        if (choice === "cancel") return;
        action.remainingOnly = choice === "remaining";
      }
      if (await ownership.assignSet(action)) rerenderAllocation(button.dataset.ownerAction);
    });
    wrap.append(button);
    group.append(wrap);
  }
  return group;
}

function mercariLink(lot) {
  const link = element("a", "", "Оголошення Mercari");
  link.href = lot.link;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function lotPhoto(lot) {
  return {url:lot.photo, thumb:lot.photoThumb};
}

function photoButton(photo, label, className = "", fallback) {
  const button = element("button", "thumbnail " + className);
  button.type = "button";
  button.setAttribute("aria-label", label);
  const img = element("img");
  img.alt = label;
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  let displayed = photo;
  let currentSrc;
  function loadPreview(src) {
    currentSrc = src;
    button.classList.toggle("image-ready",loadedThumbnails.has(src));
    img.src = src;
  }
  img.addEventListener("load",()=>{
    loadedThumbnails.add(currentSrc);
    button.classList.add("image-ready");
  });
  img.addEventListener("error", () => {
    loadedThumbnails.delete(currentSrc);
    if (currentSrc !== displayed.url) {
      loadPreview(displayed.url);
      return;
    }
    if (fallback && displayed !== fallback) {
      displayed = fallback;
      img.alt = "Фото відповідного лота Mercari";
      button.classList.replace("card-art","lot-art");
      button.setAttribute("aria-label",img.alt);
      loadPreview(fallback.thumb ?? fallback.url);
      return;
    }
    img.remove();
    button.classList.add("missing");
    button.classList.remove("image-ready");
    button.setAttribute("aria-label",label+" · фото недоступне");
    button.title = "Фото недоступне";
    button.disabled = true;
  });
  loadPreview(photo.thumb ?? photo.url);
  button.append(img);
  button.addEventListener("click", () => {
    window.photoViewer.open(displayed.url, img.alt, button.classList.contains("card-art"));
  });
  return button;
}

function cardIdentity(card) {
  const name = element("div","included-name");
  const image = photos[photoKey(card)];
  if (image) name.append(photoButton(image,"Зображення карти "+card.name+(card.number ? " "+card.number : ""),"thumb-small card-art"));
  const copy = element("div");
  copy.append(cardTitle("strong",card.name,card.qty),element("span","card-number",card.set+" "+(card.number ?? "без номера")));
  name.append(copy);
  return name;
}

function listOfCards(cards, label, className, section) {
  const details = element("details", className);
  details.dataset.renderKey = section;
  details.append(element("summary", "", label));
  const hasPrices = cards.some((card) => card.prices);
  const list = element("ul", "included" + (hasPrices ? " set-included" : ""));
  list.tabIndex = 0;
  if (hasPrices) list.setAttribute("aria-label","Карти в наборі з цінами за штуку");
  for (const card of cards) {
    const row = element("li");
    row.dataset.renderKey = photoKey(card);
    row.append(cardIdentity(card));
    const counter = element("div","included-cost");
    counter.append(element("strong","",card.qty+" шт."));
    if (card.prices) counter.append(element("span","",card.prices.map((price) => perCard.format(price)).join(" + ")+" / карта"));
    row.append(counter);
    if (showOwnerDetails()) row.append(ownerControls(card.stock,card.name,section+photoKey(card)));
    list.append(row);
  }
  details.append(list);
  return details;
}

function lotContents(lot, section) {
  return listOfCards(lot.cards,"Склад лота","lot-cards",section);
}

function cardsInSet(lots, viewedLots, allLots) {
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
  const orderedKeys = new Set(allLots.flatMap(({id})=>collection.lots[id].cards.map(photoKey)));
  return [...orderedKeys].map((key)=>cards.get(key)).filter(Boolean);
}

function lotPanel(id, lot, quantity, showContents, section) {
  const panel = element("article", "lot");
  panel.dataset.renderKey = id;
  panel.append(photoButton(lotPhoto(lot), "Фото Mercari — " + lot.title,"lot-art"));
  const copy = element("div","lot-copy");
  copy.append(element("h3", "", lot.title),
    element("p", "status" + (isPending(lot) ? " pending" : ""), lot.day + " грудня · " + lot.status),
    element("p", "", lot.quantity + " карт · " + currency.format(lot.amount)),
    mercariLink(lot));
  if (quantity !== lot.quantity) copy.append(element("p", "", "У цьому рядку " + quantity + " шт."));
  if (lot.note) copy.append(element("p", "", lot.note));
  if (showOwnerDetails() && collection.lots[id].quantity > 1 && !showContents) {
    copy.append(setControls([id],section,lot.title));
  }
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
  entry.classList.toggle("is-set",Boolean(row.grouped));
  const context = cardEntryKey(row);
  entry.dataset.renderKey = context;
  const head = element("div", "entry-head");
  const firstLot = collection.lots[row.lots[0].id];
  const cardPhoto = photos[photoKey(row)];
  const lotImage = lotPhoto(firstLot);
  head.append(photoButton(
    cardPhoto ?? lotImage,
    cardPhoto ? "Зображення карти " + row.name + " " + row.number : "Фото лота Mercari — " + firstLot.title,
    "thumb-main " + (cardPhoto ? "card-art" : "lot-art"),
    cardPhoto ? lotImage : undefined,
  ));
  const copy = element("div","entry-copy");
  const setCards = row.grouped ? cardsInSet(row.lots,viewedLots,row.allLots) : null;
  const copies = setCards
    ? (row.quantity === row.fullQuantity && setCards.every(({qty})=>qty === 2) ? 2 : 1)
    : row.quantity;
  copy.append(cardTitle("h2",row.name,copies));
  const meta = element("p", "meta");
  const {first,last} = dateSpan(row.lots);
  const date = first === last ? last + " грудня" : first + "–" + last + " грудня";
  const variant = row.grouped && row.quantity !== row.fullQuantity ? row.quantity+" із "+row.fullQuantity+" карт набору" : row.variant;
  const rarity = !row.grouped && ["AR","SAR","SR","CHR","RR","Промо","Репринт 30th"].includes(variant);
  if (rarity) entry.dataset.cardRarity = variant;
  meta.append(element("span","edition",row.set), element("span","",row.number ?? "Без номера"),
    element("span",rarity ? "card-rarity" : "",variant),element("span","entry-date",date));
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
  if (showOwnerDetails()) {
    if (row.grouped) {
      copy.append(setControls(row.allLots.map(({id})=>id),context,row.name));
    } else {
      const keys = row.lots.map(({id})=>ownership.key(id,row));
      copy.append(ownerControls(keys,row.name,context));
    }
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
  detail.dataset.renderKey = context + "|lots";
  const detailLabel = row.lots.length > 1 ? "Лоти Mercari ("+row.lots.length+")"
    : row.grouped ? "Фото й оголошення Mercari" : "Фото й склад лота";
  detail.append(element("summary","",detailLabel));
  const lots = element("div","lot-list");
  for (const {id,quantity} of row.lots) lots.append(lotPanel(id,viewedLots.get(id),quantity,!row.grouped,context+"|"+id));
  detail.append(lots);
  entry.append(head);
  if (setCards) entry.append(listOfCards(setCards,"Карти в наборі ("+setCards.length+")","details-section",context+"|set"));
  entry.append(detail);
  return entry;
}

function lotEntry(id, lot) {
  const pending = isPending(lot);
  const entry = element("article","entry lot-entry" + (pending ? " is-pending" : ""));
  entry.dataset.renderKey = "lot|" + id;
  const head = element("div","entry-head");
  head.append(photoButton(lotPhoto(lot),"Фото Mercari — " + lot.title,"thumb-main lot-art"));
  const copy = element("div","entry-copy");
  copy.append(element("h2","",lot.title),
    element("p","meta",lot.day+" грудня"),
    element("span","status"+(pending?" pending":""),lot.status));
  const actions = element("div","lot-actions");
  actions.append(mercariLink(lot));
  copy.append(actions);
  if (showOwnerDetails() && collection.lots[id].quantity > 1) {
    copy.append(setControls([id],entry.dataset.renderKey,lot.title));
  }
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
  return lotWithCards(lot,cards);
}

function lotWithCards(lot,cards) {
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
  return {...row,lots:refs,allLots:row.lots,fullQuantity:row.quantity,
    pending:refs.every(({id})=>isPending(lots.get(id))),
    quantity:refs.reduce((sum,{quantity})=>sum+quantity,0),
    amount:refs.reduce((sum,{id,quantity})=>sum+quantity*lots.get(id).unit,0)};
}

const renderKey = (node) => node.dataset.renderKey ?? node.tagName;

function updateChildren(parent, nextChildren, keepPosition) {
  const desired = [...nextChildren];
  const current = new Map([...parent.children].map((node)=>[renderKey(node),node]));
  const keys = new Set(desired.map(renderKey));
  const scrollList = keepPosition && parent.matches(".included") && parent.scrollTop > 0;
  const listTop = scrollList ? parent.getBoundingClientRect().top : 0;
  const anchor = scrollList && [...current.values()].find((node)=>
    keys.has(renderKey(node)) && node.getBoundingClientRect().bottom > listTop);
  const anchorTop = anchor ? anchor.getBoundingClientRect().top - listTop : 0;
  for (const [key,node] of current) if (!keys.has(key)) node.remove();

  let cursor = parent.firstElementChild;
  for (const next of desired) {
    const node = current.get(renderKey(next)) ?? next;
    if (node !== cursor) parent.insertBefore(node,cursor);
    if (node === next || node.isEqualNode(next)) {
      cursor = node.nextElementSibling;
    } else if (node.matches(".entry, .lot-list, .lot, details, .included")) {
      node.className = next.className;
      updateChildren(node,next.children,keepPosition);
      cursor = node.nextElementSibling;
    } else if (node.matches("summary")) {
      node.textContent = next.textContent;
      cursor = node.nextElementSibling;
    } else {
      node.replaceWith(next);
      cursor = next.nextElementSibling;
    }
  }
  if (anchor) {
    const row = [...parent.children].find((node)=>renderKey(node) === renderKey(anchor));
    parent.scrollTop += row.getBoundingClientRect().top - parent.getBoundingClientRect().top - anchorTop;
  }
}

function render({keepOrder = false} = {}) {
  const previousOrder = new Map([...listing.children].map((node,index)=>[renderKey(node),index]));
  function order(items, key, amount, date) {
    const result = sorted(items,amount,date);
    if (!keepOrder) return result;
    const placement = (item) => previousOrder.get(key(item)) ?? previousOrder.size;
    return [...result].sort((a,b)=>placement(a)-placement(b));
  }
  const projected = new Map(lotEntries.map(([id,lot])=>[id,viewedLot(id,lot)]));
  const visible = new Map();
  for (const [id,lot] of projected) {
    if (state.status !== "all" && isPending(lot) !== (state.status === "pending")) continue;
    visible.set(id,state.rarity ? lotWithCards(lot,lot.cards.filter((card)=>card.rarity === state.rarity)) : lot);
  }
  const {max,anton,free} = ownership.counts(ownership.totalKeys);
  let shown;
  const results = document.createDocumentFragment();
  if (state.view === "cards") {
    shown = cardRows.map((row)=>viewedRow(row,visible)).filter((row) => row.quantity && matches([
      row.name,row.set,row.number,row.variant,
      ...(row.grouped ? row.lots.flatMap(({id}) => visible.get(id).cards.flatMap((card) => [card.name,card.number])) : []),
    ]));
    for (const row of order(shown,cardEntryKey,(row)=>row.amount,(row)=>dateSpan(row.lots).last)) {
      results.append(cardEntry(row,visible));
    }
  } else {
    shown = [...visible].filter(([,lot])=>lot.quantity && matches([
      lot.title,...lot.cards.flatMap((card)=>[card.set,card.number,card.name]),
    ]));
    for (const [id,lot] of order(shown,([id])=>"lot|"+id,([,lot])=>lot.amount,([,lot])=>lot.day)) {
      results.append(lotEntry(id,lot));
    }
  }
  if (!shown.length) {
    const message = state.owner === "free" && !free
      ? "Усі карти вже розподілені."
      : "За цими умовами карт не знайдено.";
    results.append(element("p","empty",message));
  }
  const nextKeys = new Set([...results.children].map(renderKey));
  const anchor = keepOrder && window.scrollY > 0 && [...listing.children].find((node)=>
    nextKeys.has(renderKey(node)) && node.getBoundingClientRect().bottom > 0);
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
  updateChildren(listing,results.children,keepOrder);
  document.querySelector("#result-count").textContent = "Результатів " + shown.length;
  const ownerCount = document.querySelector("#owner-count");
  ownerCount.hidden = !ownership.isReady();
  ownerCount.textContent = "Розподілено "+(max+anton)+" із "+(max+anton+free)+" карт";
  for (const button of document.querySelectorAll(".owner-switch [data-owner]:not([data-owner='all'])")) {
    button.disabled = !ownership.isReady();
  }
  const ownerQuantities = {max,anton,free};
  for (const badge of document.querySelectorAll(".filter-count")) {
    badge.hidden = !ownership.isReady();
    badge.textContent = ownerQuantities[badge.parentElement.dataset.owner];
  }
  rarityChip.hidden = !state.rarity;
  rarityChip.textContent = state.rarity;
  rarityChip.setAttribute("aria-label","Прибрати фільтр рідкості "+state.rarity);
  resetFilters.hidden = Object.entries(initialFilters).every(([key,value])=>state[key] === value);
  document.querySelector("#share-owners").hidden = !ownership.isEditable();
  document.querySelector("#import-owners").hidden = !ownership.isEditable() || !ownership.canImport || !free;
  renderOverview([...projected.values()]);
  if (anchor) window.scrollBy(0,anchor.getBoundingClientRect().top-anchorTop);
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

function focusCatalog() {
  catalogControls.focus({preventScroll:true});
  catalogControls.scrollIntoView({block:"start"});
}

function filterRarity(rarity) {
  state.rarity = rarity === state.rarity ? "" : rarity;
  render();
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
      const trigger = element("button","rarity-trigger");
      trigger.type = "button";
      trigger.setAttribute("aria-pressed",String(state.rarity === rarity));
      trigger.addEventListener("click",()=>{
        filterRarity(rarity);
        focusCatalog();
      });
      const heading = element("span","rarity-title");
      const label = element("span","rarity-label",rarity);
      if (labels.has(rarity)) label.title = labels.get(rarity);
      heading.append(label,element("strong","rarity-total",bought+pending));
      const bar = element("span","rarity-bar");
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
      trigger.append(heading,bar,split);
      row.append(trigger);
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
searchInput.addEventListener("input", ({target}) => {
  state.query = byName(target.value).trim();
  render();
});
document.querySelector("#catalog-jump").addEventListener("click",focusCatalog);
rarityChip.addEventListener("click",()=>{
  filterRarity("");
  catalogControls.focus({preventScroll:true});
});
resetFilters.addEventListener("click",()=>{
  Object.assign(state,initialFilters);
  sortControl.value = state.sort;
  searchInput.value = "";
  for (const key of ["owner","status"]) {
    for (const button of document.querySelectorAll("[data-"+key+"]")) {
      button.setAttribute("aria-pressed",String(state[key] === button.dataset[key]));
    }
  }
  render();
  catalogControls.focus({preventScroll:true});
});

function connectHeaderFoil(header) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rest = {x:70,y:46,intensity:0};
  let position = {...rest};
  let target = rest;
  let frame = 0;

  function draw() {
    let moving = false;
    for (const key of ["x","y","intensity"]) {
      const distance = target[key]-position[key];
      if (Math.abs(distance) < .002) position[key] = target[key];
      else {
        position[key] += distance*.24;
        moving = true;
      }
    }
    header.style.setProperty("--header-light-x",position.x+"%");
    header.style.setProperty("--header-light-y",position.y+"%");
    header.style.setProperty("--header-foil-opacity",String(.42+position.intensity*.46));
    header.style.setProperty("--header-glare-opacity",String(.38+position.intensity*.35));
    frame = moving ? window.requestAnimationFrame(draw) : 0;
  }

  function follow(event) {
    if (reducedMotion.matches) return;
    const rect = header.getBoundingClientRect();
    const percent = (offset,size)=>Math.max(0,Math.min(100,offset*100/size));
    target = {x:percent(event.clientX-rect.left,rect.width),y:percent(event.clientY-rect.top,rect.height),intensity:1};
    if (!frame) frame = window.requestAnimationFrame(draw);
  }

  function reset() {
    target = rest;
    if (!frame) frame = window.requestAnimationFrame(draw);
  }

  header.addEventListener("pointermove",follow);
  header.addEventListener("pointerdown",follow);
  header.addEventListener("pointerleave",reset);
  header.addEventListener("pointercancel",reset);
  reducedMotion.addEventListener("change",()=>{
    if (!reducedMotion.matches) return;
    window.cancelAnimationFrame(frame);
    frame = 0;
    position = {...rest};
    target = rest;
    draw();
  });
}
connectHeaderFoil(document.querySelector(".site-header"));

document.querySelector("#share-owners").addEventListener("click",async()=>{
  if (!ownership.isEditable()) return;
  const href = ownership.editLink();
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
syncStatus.hidden = false;
ownership.startSync((message, changed) => {
  syncStatus.textContent = message;
  if (changed) rerenderAllocation();
});
importOwners.addEventListener("click", async () => {
  if (await ownership.importLocal()) rerenderAllocation();
});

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
