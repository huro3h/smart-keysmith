const KEY = "smart-keysmith.presets";
const OPEN_KEY = "smart-keysmith.settingsOpen";
const listeners = [];
const $ = (id) => document.getElementById(id);

export async function readPresets() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
}

export async function writePresets(presets) {
  try {
    localStorage.setItem(KEY, JSON.stringify(presets));
  } catch {}
  for (const callback of listeners) callback();
}

export function onPresetsChanged(callback) {
  listeners.push(callback);
}

export const VERSION = "__VERSION__";

export const ROW_REGEN = true;

export const EXPORT_FILE = null;

const scrollBehavior = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

function setSettingsOpen(open) {
  $("settings").hidden = !open;
  $("openOptions").setAttribute("aria-pressed", String(open));
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "");
  } catch {}
}

export function openEditor() {
  const open = $("settings").hidden;
  setSettingsOpen(open);
  if (open) $("settings").scrollIntoView({ behavior: scrollBehavior(), block: "start" });
}

$("closeSettings").onclick = () => {
  setSettingsOpen(false);
  scrollTo({ top: 0, behavior: scrollBehavior() });
  $("openOptions").focus({ preventScroll: true });
};

let wasOpen = false;
try {
  wasOpen = !!localStorage.getItem(OPEN_KEY);
} catch {}
setSettingsOpen(wasOpen);
