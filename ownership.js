"use strict";

(() => {
  const storageKey = "pokemon-december-2026-owners-v1";
  const people = {max:"Макс",anton:"Антон"};
  const offsets = {max:0,anton:1};
  const modes = new Set(["all","max","anton","assigned","free"]);
  const stock = new Map();
  const lots = new Map();
  const limits = [];
  const key = (id,card) => id+"|"+card.set+"|"+(card.number ?? card.name);
  for (const [id,lot] of Object.entries(window.pokemonCollection.lots)) {
    const start = limits.length;
    for (const card of lot.cards) {
      stock.set(key(id,card),limits.length);
      limits.push(card.qty);
    }
    lots.set(Number(id.slice(1)).toString(36),{start,length:lot.cards.length});
  }

  function decode(value) {
    try {
      if (value == null) return null;
      const data = new Uint8Array(2*limits.length);
      if (!value) return data;
      for (const group of value.split(".")) {
        const [id,encoded] = group.split("~");
        if (!/^[a-z0-9]+$/.test(id) || !/^[A-Za-z0-9_-]+$/.test(encoded ?? "")) return null;
        const lot = lots.get(id);
        if (!lot) continue;
        const values = atob(encoded.replaceAll("-","+").replaceAll("_","/"));
        if (values.length !== 2*lot.length) continue;
        for (let i=0;i<lot.length;i++) {
          const index = lot.start+i;
          const max = values.charCodeAt(2*i);
          const anton = values.charCodeAt(2*i+1);
          if (max+anton>limits[index]) continue;
          data[2*index] = max;
          data[2*index+1] = anton;
        }
      }
      return data;
    } catch {
      return null;
    }
  }

  function encode(data) {
    const groups = [];
    for (const [id,{start,length}] of lots) {
      const values = data.subarray(2*start,2*(start+length));
      if (!values.some(Boolean)) continue;
      const encoded = btoa(String.fromCharCode(...values)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
      groups.push(id+"~"+encoded);
    }
    return groups.join(".");
  }

  function fromStorage() {
    try { return decode(localStorage.getItem(storageKey)); }
    catch { return null; }
  }

  const params = new URLSearchParams(location.hash.slice(1));
  const imported = decode(params.get("розподіл"));
  const local = imported ?? fromStorage();
  const shareKey = params.get("shared");
  const shared = /^[A-Za-z0-9_-]{32}$/.test(shareKey ?? "");
  window.addEventListener("hashchange",()=>{
    if (new URLSearchParams(location.hash.slice(1)).get("shared") !== shareKey) location.reload();
  });
  const data = shared || !local ? new Uint8Array(2*limits.length) : local;
  const endpoint = "https://pokemon-meest-shared.abiboblf.chatgpt.site/distribution";
  const publicCatalog = "https://bloodfalka.github.io/pokemon-meest-december-2026/";
  const requested = params.get("перегляд");
  const initialView = (imported || shared) && modes.has(requested) ? requested : "all";
  let revision = -1;
  let requestInProgress = false;
  let polling = false;
  let announce = () => {};
  const isEditable = () => !shared || revision >= 0;
  const synced = "Спільний розподіл · Синхронізовано";

  function counts(keys) {
    const result = {max:0,anton:0,free:0};
    for (const value of keys) {
      const i = stock.get(value);
      if (i === undefined) continue;
      result.max += data[2*i];
      result.anton += data[2*i+1];
      result.free += limits[i]-data[2*i]-data[2*i+1];
    }
    return result;
  }

  function quantity(keys,view) {
    const {max,anton,free} = counts(keys);
    if (view === "max") return max;
    if (view === "anton") return anton;
    if (view === "free") return free;
    return max+anton+(view === "all" ? free : 0);
  }

  function copyCounts(index) {
    return [data[2*index],data[2*index+1]];
  }

  function saveLocal() {
    try { localStorage.setItem(storageKey,encode(data)); } catch {}
    if (imported) history.replaceState(null,"",link("all"));
  }

  async function change(keys,person,delta) {
    if (!isEditable() || !Object.hasOwn(offsets,person) || ![1,-1].includes(delta)) return false;
    const selected = keys.find((value)=>{
      const i = stock.get(value);
      if (i === undefined) return false;
      return delta === 1 ? data[2*i]+data[2*i+1]<limits[i] : data[2*i+offsets[person]]>0;
    });
    if (selected === undefined) return false;
    const index = stock.get(selected);
    if (shared) return send({type:"change",key:selected,person,delta,before:copyCounts(index)});
    data[2*index+offsets[person]] += delta;
    saveLocal();
    return true;
  }

  function setAction(keys,person) {
    return {type:"assign-set",person,before:[...new Set(keys)].map((key)=>[key,copyCounts(stock.get(key))])};
  }

  async function assignSet(action) {
    if (!isEditable()) return false;
    if (shared) return send(action);
    const items = action.before.map(([key,before])=>[stock.get(key),before]);
    const unchanged = items.every(([index,[max,anton]])=>data[2*index] === max && data[2*index+1] === anton);
    if (!unchanged) return false;
    for (const [index,[max,anton]] of items) {
      const keepMax = action.remainingOnly ? max : 0;
      const keepAnton = action.remainingOnly ? anton : 0;
      data[2*index] = action.person === "max" ? limits[index]-keepAnton : keepMax;
      data[2*index+1] = action.person === "anton" ? limits[index]-keepMax : keepAnton;
    }
    saveLocal();
    return true;
  }

  function link(view) {
    if (shared) return publicCatalog + "#shared=" + shareKey;
    const url = new URL(location.href);
    url.hash = new URLSearchParams({"розподіл":encode(data),"перегляд":view}).toString();
    return url.href;
  }

  function setBoard(board) {
    if (!Number.isSafeInteger(board.revision) || board.revision <= revision || !board.assignments) return false;
    data.fill(0);
    for (const [key,copies] of Object.entries(board.assignments)) {
      const index = stock.get(key);
      if (index === undefined) continue;
      data[2*index] = copies[0];
      data[2*index+1] = copies[1];
    }
    revision = board.revision;
    return true;
  }

  async function request(action) {
    const headers = {Authorization:"Bearer " + shareKey};
    if (action) headers["Content-Type"] = "application/json";
    const response = await fetch(endpoint, {
      method: action ? "POST" : "GET",
      headers,
      body: action ? JSON.stringify(action) : undefined,
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401) throw new Error("Недійсне посилання на спільний розподіл");
    if (!response.ok && response.status !== 409) throw new Error("Спільний розподіл тимчасово недоступний");
    return {board:await response.json(),conflict:response.status === 409};
  }

  async function refresh(force = false) {
    if ((!force && document.hidden) || requestInProgress || polling) return;
    polling = true;
    try {
      const {board} = await request();
      if (requestInProgress) return;
      const changed = setBoard(board);
      if (changed || lastRefreshFailed) announce(synced,changed);
      lastRefreshFailed = false;
    } catch (error) {
      lastRefreshFailed = true;
      if (!requestInProgress) announce(error.name === "TypeError" || error.name === "TimeoutError"
        ? "Спільний розподіл тимчасово недоступний" : error.message,false);
    } finally {
      polling = false;
    }
  }

  let lastRefreshFailed = false;
  function startSync(onUpdate) {
    announce = onUpdate;
    announce("Підключаю спільний розподіл…",false);
    document.addEventListener("visibilitychange",()=>refresh());
    window.addEventListener("focus",()=>refresh());
    window.setInterval(refresh,4500);
    void refresh(true);
  }

  async function send(action) {
    if (!isEditable() || requestInProgress) return false;
    requestInProgress = true;
    announce("Зберігаю розподіл…",false);
    try {
      const {board,conflict} = await request(action);
      const changed = setBoard(board);
      if (conflict) {
        announce("Розподіл уже змінився. Перевір і повтори дію.",changed);
        return false;
      }
      const message = action.type === "import" && board.skipped
        ? "Перенесено вільні позиції. Наявний розподіл збережено."
        : synced;
      announce(message,false);
      return true;
    } catch {
      announce("Не вдалося підтвердити збереження. Перевір стан перед повтором.",false);
      return false;
    } finally {
      requestInProgress = false;
    }
  }

  function importLocal() {
    const assignments = {};
    if (local) for (const [key,index] of stock) {
      const copies = [local[2*index],local[2*index+1]];
      if (copies.some(Boolean)) assignments[key] = copies;
    }
    return send({type:"import",assignments});
  }

  window.cardOwnership = {
    key,quantity,change,setAction,assignSet,counts,link,initialView,people,shared,isEditable,startSync,importLocal,
    canImport:local?.some(Boolean) ?? false,totalKeys:[...stock.keys()],
  };
})();
