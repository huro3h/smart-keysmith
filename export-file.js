const DB_NAME = "export-file";
const STORE = "handles";
const DIR_KEY = "exportDir";
const NAME_KEY = "fileName";
const OLD_FILE_KEY = "exportFile";
const DEFAULT_NAME = "smart-keysmith-settings.json";

export const canPickFolder = typeof window.showDirectoryPicker === "function";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function load(key) {
  try {
    return (await withStore("readonly", (store) => store.get(key))) ?? null;
  } catch (e) {
    return null;
  }
}

const save = (key, value) => withStore("readwrite", (store) => store.put(value, key));

export const loadExportDir = () => load(DIR_KEY);

export async function loadFileName() {
  return (await load(NAME_KEY)) ?? (await load(OLD_FILE_KEY))?.name ?? DEFAULT_NAME;
}

export async function saveFileName(input) {
  let name = input.trim();
  if (!name || /[/\\:]/.test(name) || name.startsWith(".")) {
    throw new Error("ファイル名に / \\ : は使えません。先頭を . にもできません");
  }
  if (!name.toLowerCase().endsWith(".json")) name += ".json";
  await save(NAME_KEY, name);
  return name;
}

async function pickDir(current) {
  try {
    const dir = await window.showDirectoryPicker({
      id: DB_NAME,
      mode: "readwrite",
      ...(current ? { startIn: current } : {})
    });
    await save(DIR_KEY, dir);
    return dir;
  } catch (e) {
    if (e && e.name === "AbortError") return null;
    throw e;
  }
}

export async function exportToFile(text, { chooseDir = false } = {}) {
  const name = await loadFileName();
  const current = await loadExportDir();
  let dir = chooseDir ? null : current;
  if (dir && (await dir.queryPermission({ mode: "readwrite" })) !== "granted") {
    if ((await dir.requestPermission({ mode: "readwrite" })) !== "granted") dir = null;
  }
  if (!dir) {
    dir = await pickDir(current);
    if (!dir) return null;
  }
  const file = await dir.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  await writable.write(text);
  await writable.close();
  return { path: `${dir.name}/${name}` };
}
