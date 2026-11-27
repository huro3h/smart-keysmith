import { COMMON_SYM, DEFAULT_PRESETS, findPreset, normalizePreset, generate, poolSize, presetLabel } from "./generator.js";
import { loadSettings } from "./settings.js";
import { EXPORT_FILE, writePresets } from "./platform.js";

const $ = (id) => document.getElementById(id);
const CHECKS = ["upper", "lower", "digit", "sym", "each", "ambig", "alphaStart"];
const DG = "0123456789";
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const DUP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="15" x2="15" y1="12" y2="18"/><line x1="12" x2="18" y1="15" y2="15"/><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;
const DEL_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;

let presets = [];
let editingId = "";

const editing = () => findPreset(presets, editingId);

async function save() {
  await writePresets(presets);
}

function toast(text, onUndo) {
  const el = $("status");
  const msg = document.createElement("span");
  msg.textContent = text;
  el.replaceChildren(msg);
  if (onUndo) {
    const undo = document.createElement("button");
    undo.className = "undo";
    undo.textContent = "元に戻す";
    undo.onclick = async () => {
      await onUndo();
      toast("元に戻しました");
    };
    el.append(undo);
  }
  el.classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("on"), onUndo ? 6000 : 1600);
}

function ask(text, yesLabel, onYes) {
  $("confirmText").textContent = text;
  $("confirmYes").textContent = yesLabel;
  $("confirmYes").onclick = () => {
    $("confirmBox").hidden = true;
    onYes();
  };
  $("confirmBox").hidden = false;
}
$("confirmNo").onclick = () => ($("confirmBox").hidden = true);

function renderList() {
  const ul = $("presets");
  ul.replaceChildren();
  presets.forEach((p) => {
    const li = document.createElement("li");
    li.dataset.id = p.id;
    li.classList.toggle("editing", p.id === editingId);

    const handle = document.createElement("span");
    handle.className = "drag-handle";
    handle.textContent = "⠿";
    handle.title = "ドラッグして並べ替え";
    handle.setAttribute("draggable", "true");

    const name = document.createElement("button");
    name.className = "name";
    name.textContent = presetLabel(p);
    name.onclick = () => selectForEdit(p.id);

    const dup = document.createElement("button");
    dup.className = "row-btn";
    dup.innerHTML = DUP_ICON;
    dup.title = "複製";
    dup.setAttribute("aria-label", `「${presetLabel(p)}」を複製`);
    dup.onclick = () => duplicate(p.id);

    const del = document.createElement("button");
    del.className = "row-btn danger";
    del.innerHTML = DEL_ICON;
    del.title = "削除";
    del.setAttribute("aria-label", `「${presetLabel(p)}」を削除`);
    del.disabled = presets.length <= 1;
    del.onclick = () => remove(p.id);

    li.append(handle, name, dup, del);
    ul.append(li);
  });
  $("editingName").textContent = presetLabel(editing());
}

function rowAfter(container, y, includeDragging = false) {
  let closest = { offset: Number.NEGATIVE_INFINITY, element: null };
  for (const row of container.querySelectorAll(includeDragging ? "li" : "li:not(.dragging)")) {
    const box = row.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) closest = { offset, element: row };
  }
  return closest.element;
}

async function persistOrder() {
  const byId = new Map(presets.map((p) => [p.id, p]));
  const reordered = [...$("presets").children].map((li) => byId.get(li.dataset.id)).filter(Boolean);
  if (reordered.length !== presets.length) return;
  if (reordered.every((p, i) => p === presets[i])) return;
  presets = reordered;
  await save();
}

function moveRow(listEl, row, y) {
  const after = rowAfter(listEl, y);
  if (after == null) listEl.appendChild(row);
  else if (after !== row) listEl.insertBefore(row, after);
}

function showDropLine(listEl, line, after) {
  const rows = [...listEl.querySelectorAll("li")];
  if (rows.length === 0) return;
  const last = rows[rows.length - 1];
  const y = after ? after.offsetTop : last.offsetTop + last.offsetHeight;
  line.style.top = `${y}px`;
  if (!line.isConnected) listEl.append(line);
}

const AUTO_SCROLL_ZONE = 64;
const AUTO_SCROLL_MAX_SPEED = 18;

function autoScrollSpeed(y) {
  const bottom = window.innerHeight;
  if (y < AUTO_SCROLL_ZONE) {
    return -AUTO_SCROLL_MAX_SPEED * Math.min(1, (AUTO_SCROLL_ZONE - y) / AUTO_SCROLL_ZONE);
  }
  if (y > bottom - AUTO_SCROLL_ZONE) {
    return AUTO_SCROLL_MAX_SPEED * Math.min(1, (y - (bottom - AUTO_SCROLL_ZONE)) / AUTO_SCROLL_ZONE);
  }
  return 0;
}

function enableDragReorder(listEl) {
  let dragging = null;
  let dropBefore = null;
  let dropped = false;
  let pointerY = null;
  let lastDragoverAt = 0;
  let scrollFrame = 0;

  const line = document.createElement("div");
  line.className = "drop-line";

  function autoScrollStep() {
    scrollFrame = 0;
    if (!dragging) return;
    if (pointerY != null && performance.now() - lastDragoverAt < 200) {
      const speed = autoScrollSpeed(pointerY);
      const scroller = document.scrollingElement;
      const before = scroller.scrollTop;
      if (speed !== 0) scroller.scrollTop += speed;
      if (scroller.scrollTop !== before && line.isConnected) {
        dropBefore = rowAfter(listEl, pointerY, true);
        showDropLine(listEl, line, dropBefore);
      }
    }
    scrollFrame = requestAnimationFrame(autoScrollStep);
  }

  document.addEventListener("dragover", (event) => {
    if (!dragging) return;
    pointerY = event.clientY;
    lastDragoverAt = performance.now();
  });

  listEl.addEventListener("dragstart", (event) => {
    const handle = event.target.closest(".drag-handle");
    if (!handle) return;
    dragging = handle.closest("li");
    dropBefore = dragging.nextElementSibling;
    dropped = false;
    pointerY = null;
    dragging.classList.add("dragging");
    if (!scrollFrame) scrollFrame = requestAnimationFrame(autoScrollStep);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", dragging.dataset.id);
  });

  listEl.addEventListener("dragover", (event) => {
    if (!dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    dropBefore = rowAfter(listEl, event.clientY, true);
    showDropLine(listEl, line, dropBefore);
  });

  listEl.addEventListener("dragleave", (event) => {
    if (!dragging || listEl.contains(event.relatedTarget)) return;
    line.remove();
  });

  listEl.addEventListener("drop", (event) => {
    if (!dragging) return;
    event.preventDefault();
    dropped = true;
  });

  listEl.addEventListener("dragend", () => {
    if (!dragging) return;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    line.remove();
    dragging.classList.remove("dragging");
    const moved = dragging;
    dragging = null;
    if (!dropped || dropBefore === moved || dropBefore === moved.nextElementSibling) return;
    if (dropBefore == null) listEl.appendChild(moved);
    else listEl.insertBefore(moved, dropBefore);
    void persistOrder();
  });

  listEl.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    const handle = event.target.closest(".drag-handle");
    if (!handle) return;
    event.preventDefault();
    const row = handle.closest("li");
    row.classList.add("dragging");
    const move = (e) => {
      if (e.pointerId === event.pointerId) moveRow(listEl, row, e.clientY);
    };
    const end = (e) => {
      if (e.pointerId !== event.pointerId) return;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      row.classList.remove("dragging");
      void persistOrder();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  });
}
enableDragReorder($("presets"));

function writeForm(p) {
  $("name").value = presetLabel(p);
  $("name").placeholder = presetLabel({ ...p, name: "" });
  $("lenNum").value = p.len;
  $("lenRange").value = p.len;
  CHECKS.forEach((k) => ($(k).checked = p[k]));
  $("symbols").value = p.symbols;
  $("symbols").disabled = !p.sym;
  $("symResetBtn").disabled = !p.sym;
}

function readForm() {
  const o = { id: editingId, name: $("name").value, len: $("lenNum").value, symbols: $("symbols").value };
  CHECKS.forEach((k) => (o[k] = $(k).checked));
  return normalizePreset(o);
}

function renderSymWarn(p) {
  $("symWarn").textContent = p.sym && !p.symbols.trim() ? "使う記号が空なので、記号は入りません" : "";
}

function renderPreview(p) {
  try {
    const pw = generate(p);
    const bits = Math.round(p.len * Math.log2(poolSize(p)));
    $("pw").replaceChildren(
      ...[...pw].map((c) => {
        if (ALPHA.includes(c)) return c;
        const s = document.createElement("span");
        s.className = DG.includes(c) ? "d" : "s";
        s.textContent = c;
        return s;
      }),
    );
    $("meta").textContent = `${p.len} 文字 / 候補 ${poolSize(p)} 種 / 約 ${bits} bit`;
    $("err").textContent = "";
    return true;
  } catch (e) {
    $("pw").textContent = "—";
    $("meta").textContent = "";
    $("err").textContent = `${e.message}(この内容は保存されていません)`;
    return false;
  }
}

function selectForEdit(id) {
  editingId = id;
  writeForm(editing());
  renderList();
  renderSymWarn(editing());
  renderPreview(editing());
}

async function onFormInput(event) {
  const followName = event?.target !== $("name") && !editing().name;
  if (followName) $("name").value = "";
  $("symbols").disabled = !$("sym").checked;
  $("symResetBtn").disabled = !$("sym").checked;
  const p = readForm();
  $("name").placeholder = presetLabel({ ...p, name: "" });
  if (followName) $("name").value = presetLabel(p);
  renderSymWarn(p);
  if (!renderPreview(p)) return;
  presets[presets.findIndex((x) => x.id === editingId)] = p;
  renderList();
  await save();
}

$("lenRange").oninput = (event) => {
  $("lenNum").value = $("lenRange").value;
  onFormInput(event);
};
$("lenNum").oninput = (event) => {
  const v = Number($("lenNum").value);
  if (v >= 4 && v <= 128) {
    $("lenRange").value = v;
    onFormInput(event);
  }
};
$("name").onchange = () => {
  if (!editing().name) $("name").value = presetLabel(editing());
};
$("lenNum").onchange = () => ($("lenNum").value = editing().len);
["name", "symbols"].forEach((k) => ($(k).oninput = onFormInput));
CHECKS.forEach((k) => ($(k).onchange = onFormInput));
$("symResetBtn").title = `使う記号を ${COMMON_SYM} にする`;
$("symResetBtn").onclick = () => {
  const { id, symbols } = editing();
  if (symbols === COMMON_SYM) return;
  $("symbols").value = COMMON_SYM;
  onFormInput({ target: $("symbols") });
  toast("使う記号を初期値に戻しました", async () => {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    p.symbols = symbols;
    await save();
    if (editingId === id) selectForEdit(id);
  });
};
$("regenBtn").onclick = () => renderPreview(readForm());

async function duplicate(id) {
  const i = presets.findIndex((p) => p.id === id);
  if (i < 0) return;
  const src = presets[i];
  const copy = { ...src, id: crypto.randomUUID(), name: src.name && `${src.name} のコピー` };
  presets.splice(i + 1, 0, copy);
  selectForEdit(copy.id);
  await save();
  toast(`「${presetLabel(src)}」を複製しました`);
}

async function remove(id) {
  const i = presets.findIndex((p) => p.id === id);
  if (i < 0 || presets.length <= 1) return;
  const [removed] = presets.splice(i, 1);
  const wasEditing = editingId === id;
  if (wasEditing) selectForEdit(presets[Math.min(i, presets.length - 1)].id);
  else renderList();
  await save();
  toast(`「${presetLabel(removed)}」を削除しました`, async () => {
    if (presets.some((p) => p.id === removed.id)) return;
    presets.splice(Math.min(i, presets.length), 0, removed);
    if (wasEditing) selectForEdit(removed.id);
    else renderList();
    await save();
  });
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
}

async function showExportTarget() {
  $("exportFileName").value = await EXPORT_FILE.loadFileName();
  const dir = await EXPORT_FILE.loadExportDir();
  $("exportDir").textContent = dir ? dir.name : "(フォルダは初回に選びます)";
}

async function exportPresets(chooseDir) {
  const text = `${JSON.stringify(sortKeys(presets), null, 2)}\n`;
  $("io").value = text;
  $("io").select();
  if (!EXPORT_FILE) {
    toast("書き出しました。コピーして保管してください");
    return;
  }
  try {
    $("exportFileName").value = await EXPORT_FILE.saveFileName($("exportFileName").value);
  } catch (e) {
    toast(e.message);
    return;
  }
  let result;
  try {
    result = await EXPORT_FILE.exportToFile(text, { chooseDir });
  } catch {
    toast("ファイルに書き出せませんでした。「フォルダを変更」から書き出し先を選び直してください");
    return;
  }
  if (!result) {
    toast("テキスト欄にだけ書き出しました(フォルダは選ばれませんでした)");
    return;
  }
  await showExportTarget();
  toast(`${result.path} に書き出しました`);
}

$("exportBtn").onclick = () => exportPresets(false);
$("changeExportTarget").onclick = () => exportPresets(true);
$("exportFileName").onchange = async () => {
  try {
    $("exportFileName").value = await EXPORT_FILE.saveFileName($("exportFileName").value);
  } catch (e) {
    toast(e.message);
    $("exportFileName").value = await EXPORT_FILE.loadFileName();
  }
};
$("exportFileName").onkeydown = (e) => {
  if (e.key === "Enter" && !e.isComposing) $("exportFileName").blur();
};
if (EXPORT_FILE) {
  $("exportTargetRow").hidden = false;
  showExportTarget();
}

$("importBtn").onclick = () => {
  let list;
  try {
    const raw = JSON.parse($("io").value);
    if (!Array.isArray(raw) || !raw.length || !raw.every((x) => x && typeof x.name === "string" && x.len)) throw 0;
    list = raw.map(normalizePreset);
  } catch {
    toast("JSON の形式が正しくありません");
    return;
  }
  const seen = new Set();
  for (const p of list) {
    if (seen.has(p.id)) p.id = crypto.randomUUID();
    seen.add(p.id);
  }
  ask(`今のプリセットを ${list.length} 件のプリセットで置き換えますか?`, "置き換える", async () => {
    presets = list;
    selectForEdit(presets[0].id);
    await save();
    toast(`${list.length} 件のプリセットを読み込みました`);
  });
};

$("resetBtn").onclick = () => {
  ask("プリセットをすべて初期状態に戻しますか?", "初期状態に戻す", async () => {
    presets = structuredClone(DEFAULT_PRESETS);
    selectForEdit(presets[0].id);
    await save();
    toast("初期プリセットに戻しました");
  });
};

({ presets } = await loadSettings());
selectForEdit(presets[0].id);
