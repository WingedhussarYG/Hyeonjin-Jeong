const studio = window.lucidStudio;
const program = document.documentElement.dataset.studioProgram;
const placeSelectors = { pixel: "#placeInput", vector: "#placeInput", press: "#assetInput" };
const placeSelector = placeSelectors[program];
const kinds = program === "press" ? ["image", "document", "model"] : ["image", "document"];
const kindLabels = { all: "전체", image: "이미지", document: "문서", model: "3D" };

function dropFiles(files) {
  if (!files.length) return;
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  const target = document.querySelector("#canvasWrap,#stage,#viewport,main") || document.body;
  for (const type of ["dragenter", "dragover", "drop"]) {
    target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }
}

function placeFiles(files) {
  if (!files.length) return;
  const input = document.querySelector(placeSelector);
  if (!input) return dropFiles(files);
  const transfer = new DataTransfer();
  for (const file of (input.multiple ? files : files.slice(0, 1))) transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  if (!input.multiple && files.length > 1) setTimeout(() => placeFiles(files.slice(1)), 600);
}

async function libraryFiles(ids) {
  const files = [];
  for (const id of ids) {
    const item = await studio.library.get(id);
    if (!item) throw new Error("라이브러리에서 파일을 찾을 수 없습니다.");
    const data = await studio.library.read(id);
    if (!data) throw new Error("라이브러리 파일을 읽을 수 없습니다.");
    files.push(new File([data], item.file || item.name, { type: item.mime || data.type || "" }));
  }
  return files;
}

function bindLibrary() {
  const root = document.createElement("div");
  root.id = "lucid-bridge";
  root.innerHTML =
    '<button type="button" class="lb-tab" aria-controls="studio-library-drawer" aria-expanded="false" title="Lucid Library (Ctrl+Alt+B)">LIBRARY</button>' +
    '<aside id="studio-library-drawer" class="lb-drawer" aria-label="Lucid Library" hidden>' +
    '<header><b>Library</b><span class="lb-sp"></span>' +
    '<button type="button" data-act="import" aria-label="파일을 라이브러리에 추가" title="파일을 라이브러리에 추가">＋</button>' +
    '<button type="button" data-act="close" aria-label="닫기" title="닫기">✕</button></header>' +
    '<div class="lb-filter"><input type="search" aria-label="라이브러리 검색" placeholder="검색"><select aria-label="파일 유형"></select></div>' +
    '<div class="lb-grid"></div><footer>더블클릭: 새 문서로 열기 · 배치: 현재 문서에 넣기 · 끌어다 놓기 지원</footer></aside>';
  document.documentElement.append(root);
  const tab = root.querySelector(".lb-tab");
  const drawer = root.querySelector(".lb-drawer");
  const grid = root.querySelector(".lb-grid");
  const search = root.querySelector("input");
  const kind = root.querySelector("select");
  for (const value of ["all", ...kinds]) kind.add(new Option(kindLabels[value], value));

  async function itemCard(item) {
    const card = document.createElement("div");
    card.className = "lb-item";
    card.dataset.id = item.id;
    card.draggable = true;
    card.tabIndex = 0;
    card.title = item.name;
    if (item.kind === "image") {
      const image = document.createElement("img");
      image.loading = "lazy";
      image.alt = "";
      image.src = await studio.library.url(item.id);
      card.append(image);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "lb-ph";
      placeholder.textContent = item.kind;
      card.append(placeholder);
    }
    const name = document.createElement("span");
    name.className = "lb-name";
    name.textContent = item.name;
    const actions = document.createElement("span");
    actions.className = "lb-acts";
    for (const [action, label] of [["open", "열기"], ["place", "배치"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.act = action;
      button.textContent = label;
      actions.append(button);
    }
    card.append(name, actions);
    return card;
  }

  let revision = 0;
  function status(message) {
    const paragraph = document.createElement("p");
    paragraph.className = "lb-empty";
    paragraph.textContent = message;
    grid.replaceChildren(paragraph);
  }
  async function refresh() {
    const request = ++revision;
    const selected = kind.value;
    try {
      const result = await studio.library.list({ kind: selected === "all" ? null : selected, search: search.value });
      if (result.unavailable) throw new Error(result.unavailable);
      const items = (Array.isArray(result) ? result : result.items).filter(item => kinds.includes(item.kind));
      const cards = await Promise.all(items.slice(0, 300).map(itemCard));
      if (request !== revision) return;
      if (cards.length) grid.replaceChildren(...cards);
      else status("표시할 라이브러리 항목이 없습니다.");
    } catch (error) {
      if (request === revision) status(error.message);
    }
  }
  function toggle(open = drawer.hidden) {
    drawer.hidden = !open;
    root.classList.toggle("open", open);
    tab.setAttribute("aria-expanded", String(open));
    if (open) refresh();
  }
  tab.onclick = () => toggle();
  let timer;
  search.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 150);
  };
  kind.onchange = refresh;
  studio.library.onChange(() => { if (!drawer.hidden) refresh(); });

  root.addEventListener("click", async event => {
    const button = event.target.closest("button[data-act]");
    if (!button) return;
    const item = button.closest(".lb-item");
    try {
      switch (button.dataset.act) {
        case "close": toggle(false); tab.focus(); break;
        case "import": await studio.library.import(); await refresh(); break;
        case "open": dropFiles(await libraryFiles([item.dataset.id])); break;
        case "place": placeFiles(await libraryFiles([item.dataset.id])); break;
      }
    } catch (error) {
      alert(error.message);
    }
  });
  async function openCard(event) {
    const item = event.target.closest(".lb-item");
    if (!item || event.target.closest("button")) return;
    try { dropFiles(await libraryFiles([item.dataset.id])); }
    catch (error) { alert(error.message); }
  }
  root.addEventListener("dblclick", openCard);
  root.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target.matches(".lb-item")) openCard(event);
    if (event.key === "Escape" && !drawer.hidden) { toggle(false); tab.focus(); }
  });

  // dragstart can only populate DataTransfer synchronously. Carry the ID when the File is still loading.
  let prepared;
  root.addEventListener("pointerdown", event => {
    const id = event.target.closest(".lb-item")?.dataset.id;
    if (!id || prepared?.id === id) return;
    const entry = { id };
    prepared = entry;
    libraryFiles([id]).then(files => { entry.file = files[0]; }).catch(() => {});
  });
  root.addEventListener("dragstart", event => {
    const id = event.target.closest(".lb-item")?.dataset.id;
    if (!id) return;
    event.dataTransfer.effectAllowed = "copy";
    if (prepared?.id === id && prepared.file) event.dataTransfer.items.add(prepared.file);
    else event.dataTransfer.setData("text/lucid-library", id);
  });
  root.addEventListener("dragend", () => { prepared = undefined; });
  window.addEventListener("dragover", event => {
    if (Array.from(event.dataTransfer?.types || []).includes("text/lucid-library")) event.preventDefault();
  }, true);
  window.addEventListener("drop", async event => {
    const id = event.dataTransfer?.getData("text/lucid-library");
    if (!id || event.dataTransfer.files.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try { dropFiles(await libraryFiles([id])); }
    catch (error) { alert(error.message); }
  }, true);
  window.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.altKey && event.code === "KeyB") {
      event.preventDefault();
      toggle();
    }
  }, true);

  studio.onDeliver(async message => {
    try {
      let files = [];
      if (message.libraryIds?.length) files = await libraryFiles(message.libraryIds);
      else if (message.files?.length) {
        files = message.files.map(file => file instanceof File ? file : new File([file.bytes], file.name, { type: file.mime || "" }));
      }
      if (!files.length) return;
      const placeImages = program !== "pixel" && (program === "press" || document.querySelector("[data-doc], .doc-tab")) &&
        files.every(file => file.type.startsWith("image/"));
      if (message.place || placeImages) placeFiles(files);
      else dropFiles(files);
    } catch (error) { alert(error.message); }
  });
  window.lucidBridge = { dropFiles, placeFiles, toggle, libraryFiles };
}

if (studio && placeSelector && !document.getElementById("lucid-bridge")) bindLibrary();
