"use strict";

(() => {
  const covers = {
    yellow: ["Жовта", "#f5d940", "#a35b28"],
    purple: ["Фіолетова", "#74608b", "#c35b89"],
    blue: ["Блакитна", "#65c6df", "#55839a"],
    pink: ["Рожева", "#efbdd2", "#8c70a2"],
    green: ["Зелена", "#69ae65", "#af5476"],
    orange: ["Помаранчева", "#f48b48", "#c69b36"],
    brown: ["Коричнева", "#9f6d53", "#6e4754"],
    white: ["Біла", "#e6e5e3", "#adb9ca"],
    rainbow: ["Райдужна", "#d9e2ed", "#b480be"],
  };
  const titleBySet = {"M6a":"30th CELEBRATION · M6a", "M-P":"Промо 30th · M-P"};
  const missingNames = {
    119:"Kommo-o", 121:"Ditto", 128:"Mewtwo ex", 129:"Mew ex", 131:"Gengar ex",
    151:"Darkrai & Cresselia LEGEND", 152:"Darkrai & Cresselia LEGEND",
  };
  const collator = new Intl.Collator("uk", {numeric:true});
  const sheetSize = 9;
  const saveKey = "pokemon-binder-cover";
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function catalogBySet(lots, photoKey) {
    const unique = new Map();
    for (const lot of lots) for (const card of lot.cards) unique.set(photoKey(card),card);
    const sets = new Map();
    for (const card of unique.values()) {
      if (!sets.has(card.set)) sets.set(card.set,[]);
      sets.get(card.set).push(card);
    }
    for (const [id, cards] of sets) {
      if (id === "M6a") {
        // The printed set runs from 001 to 165, including both numbered LEGEND halves.
        const numbered = Array.from({length:165},(_,index)=>{
          const number = String(index+1).padStart(3,"0")+"/103";
          return unique.get(id+" "+number) ?? {set:id,number,name:missingNames[index+1] ?? ""};
        });
        sets.set(id,[...numbered,...cards.filter(card=>!card.number)]);
      } else {
        cards.sort((a,b)=>collator.compare(a.number ?? a.name,b.number ?? b.name));
      }
    }
    return {unique,sets};
  }

  window.createCardBinder = ({root,lots,photos,photoKey,photoButton,isPending,matches}) => {
    const {unique,sets} = catalogBySet(lots,photoKey);
    const selectSet = root.querySelector("#binder-set");
    const selectPage = root.querySelector("#binder-page");
    const prev = root.querySelector("#binder-prev");
    const next = root.querySelector("#binder-next");
    const close = root.querySelector("#binder-close");
    const nav = root.querySelector(".binder-nav");
    const stage = root.querySelector(".binder-stage");
    const pages = root.querySelector(".binder-pages");
    const cover = root.querySelector(".binder-cover");
    const coverImage = cover.querySelector("img");
    const coverName = root.querySelector("#binder-cover-name");
    const swatches = root.querySelector(".binder-swatches");
    const progress = root.querySelector("#binder-progress");
    const legend = root.querySelector(".binder-legend");
    const wide = window.matchMedia("(min-width: 870px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const setOrder = [...sets.keys()].sort((a,b)=>collator.compare(a,b));
    let set = sets.has("M6a") ? "M6a" : setOrder[0];
    let page = 0;
    let opened = false;
    let entries = new Map();
    let search = "";
    let optionsKey = "";
    let sheetKey = "";
    let leafAnimation = null;
    let swipe = null;
    let ignoreTap = false;

    const span = () => wide.matches ? 2 : 1;
    const slots = () => sets.get(set) ?? [];
    const pageCount = () => Math.max(1,Math.ceil(slots().length/sheetSize));
    const normalize = (index) => Math.floor(Math.max(0,Math.min(index,pageCount()-1))/span())*span();
    const pageRange = (index) => {
      const last = Math.min(pageCount(),index+span());
      return last === index+1 ? String(last) : (index+1)+"–"+last;
    };
    const setLabel = (id) => titleBySet[id] ?? id;
    const cardLabel = (card) => [card.name,card.number].filter(Boolean).join(" ");
    const coverPath = (color) => "./photos/binder/151-"+color+".webp";

    function pickCover(color) {
      const [label,tone,trim] = covers[color];
      root.style.setProperty("--binder-tone",tone);
      root.style.setProperty("--binder-trim",trim);
      coverImage.src = coverPath(color);
      coverName.textContent = label;
      for (const swatch of swatches.children) {
        swatch.setAttribute("aria-pressed",String(swatch.value === color));
      }
      try { localStorage.setItem(saveKey,color); } catch {}
    }

    for (const [color,[label,tone,trim]] of Object.entries(covers)) {
      const button = make("button","binder-swatch");
      button.type = "button";
      button.value = color;
      button.title = label;
      button.setAttribute("aria-label",label+" обкладинка");
      button.style.setProperty("--swatch",color === "rainbow"
        ? "conic-gradient(#f7b7c4,#ecdc7f,#83cfb2,#8aabe0,#f7b7c4)"
        : "linear-gradient(125deg,"+tone+" 69%,"+trim+" 70%)");
      button.addEventListener("click",()=>pickCover(color));
      swatches.append(button);
    }
    let savedColor;
    try { savedColor = localStorage.getItem(saveKey); } catch {}
    pickCover(Object.hasOwn(covers,savedColor) ? savedColor : "yellow");
    const setIds = [set,...setOrder.filter(id=>id!==set)];
    selectSet.replaceChildren(...setIds.map(id=>new Option(setLabel(id),id)));

    function pocket(card) {
      if (!card) return make("li","binder-pocket binder-spare");
      const key = photoKey(card);
      const item = make("li","binder-pocket");
      const contents = entries.get(key);
      const printedNumber = card.number ?? "Енергія";
      item.dataset.number = printedNumber;
      const photo = photos[key];
      if (contents) {
        const label = "Зображення карти "+cardLabel(card);
        if (photo) item.append(photoButton(photo,label,"binder-card card-art"));
        else item.append(make("span","binder-no-photo",card.name));
        if (contents.qty > 1) item.append(make("span","binder-copies","×"+contents.qty));
        if (contents.pending) {
          const flag = make("span","binder-pending");
          flag.title = "Є копії, що очікують викупу";
          flag.setAttribute("aria-label", flag.title);
          item.append(flag);
        }
        item.title = cardLabel(card);
      } else {
        const filtered = unique.has(key);
        const label = filtered ? "Поза фільтром" : "Бракує в колекції";
        item.classList.add(filtered?"binder-filtered":"binder-missing");
        item.title = [cardLabel(card),label].filter(Boolean).join(" · ");
        item.setAttribute("aria-label",item.title);
        item.append(make("span","binder-pocket-mark",filtered?"—":"+"));
      }
      item.append(make("span","binder-number",printedNumber));
      return item;
    }

    function sheet(index, side) {
      const node = make("section","binder-sheet binder-sheet-"+side);
      if (index >= pageCount()) {
        node.classList.add("binder-endpaper");
        node.setAttribute("aria-hidden","true");
        return node;
      }
      node.dataset.page = index+1;
      node.setAttribute("aria-label","Сторінка "+(index+1));
      const grid = make("ol","binder-grid");
      grid.append(...Array.from({length:sheetSize},(_,i)=>pocket(slots()[index*sheetSize+i])));
      node.append(grid,make("span","binder-folio",String(index+1)));
      return node;
    }

    function controls() {
      const state = [set,pageCount(),span()].join("|");
      if (state !== optionsKey) {
        optionsKey = state;
        const options = [];
        for (let index=0;index<pageCount();index+=span()) {
          options.push(new Option("Стор. "+pageRange(index)+" / "+pageCount(),String(index)));
        }
        selectPage.replaceChildren(...options);
      }
      selectPage.value = String(page);
      prev.disabled = page === 0;
      next.disabled = page+span() >= pageCount();
      nav.hidden = legend.hidden = !opened;
      pages.inert = !opened || !!leafAnimation;
      stage.dataset.open = String(opened);
      pages.dataset.dual = String(wide.matches);
      cover.hidden = opened;
    }

    function draw() {
      page = normalize(page);
      const visibleSlots = slots().slice(page*sheetSize,(page+span())*sheetSize);
      const counts = visibleSlots.map(card=>{
        const found = entries.get(photoKey(card));
        return found ? found.qty+":"+found.pending : "0";
      });
      const key = [set,page,span(),...counts].join("|");
      if (key !== sheetKey) {
        sheetKey = key;
        pages.replaceChildren(sheet(page,wide.matches?"left":"single"));
        if (wide.matches) pages.append(sheet(page+1,"right"));
      }
      controls();
    }

    function stopTurn() {
      if (!leafAnimation) return;
      leafAnimation.cancel();
      leafAnimation = null;
      sheetKey = "";
    }

    function nextPage(index) {
      const target = normalize(index);
      if (target === page || leafAnimation || !opened) {
        selectPage.value = String(page);
        return;
      }
      if (reduced.matches) {
        page = target;
        draw();
        return;
      }
      const forward = target > page;
      const dual = wide.matches;
      const leaf = make("div","binder-leaf");
      leaf.dataset.direction = forward ? "next" : "prev";
      leaf.setAttribute("aria-hidden","true");
      leaf.inert = true;
      const startSide = dual ? (forward?"right":"left") : "single";
      const endSide = dual ? (forward?"left":"right") : "single";
      const front = sheet(page+(dual&&forward?1:0),startSide);
      const back = dual ? sheet(target+(forward?0:1),endSide) : make("div","binder-sheet");
      front.classList.add("binder-leaf-front");
      back.classList.add("binder-leaf-back");
      leaf.append(front,back);
      for (const img of leaf.querySelectorAll("img")) img.loading = "eager";
      if (dual) {
        pages.replaceChildren(sheet(forward?page:target,"left"),sheet((forward?target:page)+1,"right"));
      } else pages.replaceChildren(sheet(target,"single"));
      pages.append(leaf);
      page = target;
      sheetKey = "";
      const angle = (forward ? -1 : 1)*(dual ? 180 : 102);
      const animation = leaf.animate([{transform:"rotateY(0deg)"},{transform:"rotateY("+angle+"deg)"}],
        {duration:640,easing:"cubic-bezier(.33,.06,.24,1)",fill:"both"});
      leafAnimation = animation;
      controls();
      animation.finished.then(()=>{
        if (leafAnimation !== animation) return;
        leafAnimation = null;
        draw();
      },()=>{});
    }

    function openBook(open, moveFocus = true) {
      if (open === opened) return;
      const coverBounds = open && !reduced.matches ? coverImage.getBoundingClientRect() : null;
      stopTurn();
      opened = open;
      draw();
      if (open) {
        if (coverBounds?.width) {
          const shell = make("div","binder-cover-flight");
          shell.setAttribute("aria-hidden","true");
          const image = coverImage.cloneNode();
          const stageBounds = stage.getBoundingClientRect();
          Object.assign(image.style,{
            left:coverBounds.left-stageBounds.left+"px", top:coverBounds.top-stageBounds.top+"px",
            width:coverBounds.width+"px", height:coverBounds.height+"px",
          });
          shell.append(image);
          stage.append(shell);
          image.animate([
            {transform:"rotateY(0deg)",opacity:1},
            {transform:"rotateY(-72deg) translateZ(20px)",opacity:.92,offset:.62},
            {transform:"rotateY(-108deg) translateZ(8px)",opacity:0},
          ],{duration:640,easing:"cubic-bezier(.25,.08,.22,1)",fill:"both"}).finished.then(()=>shell.remove(),()=>shell.remove());
        }
        if (moveFocus) selectPage.focus({preventScroll:true});
      } else if (moveFocus) cover.focus({preventScroll:true});
    }

    selectSet.addEventListener("change",()=>{
      stopTurn();
      set = selectSet.value;
      page = 0;
      updateProgress();
      draw();
    });
    selectPage.addEventListener("change",()=>nextPage(Number(selectPage.value)));
    prev.addEventListener("click",()=>nextPage(page-span()));
    next.addEventListener("click",()=>nextPage(page+span()));
    cover.addEventListener("click",()=>openBook(true));
    close.addEventListener("click",()=>openBook(false));
    root.addEventListener("keydown",event=>{
      if (!opened || event.target.closest("select") || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      nextPage(page+(event.key==="ArrowLeft"?-span():span()));
    });
    wide.addEventListener("change",()=>{
      stopTurn();
      draw();
    });
    reduced.addEventListener("change",()=>{
      if (leafAnimation && reduced.matches) {
        stopTurn();
        draw();
      }
    });

    stage.addEventListener("pointerdown",event=>{
      if (!event.isPrimary) {
        swipe = null;
        return;
      }
      ignoreTap = false;
      swipe = event.pointerType === "touch" ? {id:event.pointerId,x:event.clientX,y:event.clientY} : null;
    });
    stage.addEventListener("pointerup",event=>{
      if (event.pointerId !== swipe?.id) return;
      const dx = event.clientX-swipe.x;
      const dy = event.clientY-swipe.y;
      swipe = null;
      ignoreTap = Math.hypot(dx,dy) > 12;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)*1.35) return;
      if (opened) nextPage(page+(dx<0?span():-span()));
      else if (dx<0) openBook(true);
    });
    stage.addEventListener("pointercancel",()=>{swipe = null;});
    stage.addEventListener("click",event=>{
      if (!ignoreTap || !event.detail) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },true);

    function updateProgress() {
      const visible = slots().filter(card=>entries.has(photoKey(card))).length;
      progress.textContent = visible+" / "+slots().length+" заповнено";
    }

    function update(visibleLots, query) {
      const nextEntries = new Map();
      for (const lot of visibleLots.values()) for (const card of lot.cards) {
        if (!matches([card.name,card.number,card.set,card.rarity])) continue;
        const key = photoKey(card);
        const count = nextEntries.get(key) ?? {qty:0,pending:0};
        count.qty += card.qty;
        if (isPending(lot)) count.pending += card.qty;
        nextEntries.set(key,count);
      }
      const changesCurrentPage = slots().slice(page*sheetSize,(page+span())*sheetSize).some(card=>{
        const key = photoKey(card);
        const old = entries.get(key);
        const current = nextEntries.get(key);
        return old?.qty !== current?.qty || old?.pending !== current?.pending;
      });
      entries = nextEntries;
      if (query && query !== search) {
        const first = slots().findIndex(card=>entries.has(photoKey(card)));
        if (first>=0) {
          stopTurn();
          page = normalize(Math.floor(first/sheetSize));
          openBook(true,false);
        }
      }
      search = query;
      if (changesCurrentPage) stopTurn();
      updateProgress();
      if (!leafAnimation) draw();
    }

    return {element:root,update};
  };
})();
