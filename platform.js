import * as exportFile from "./export-file.js";

export async function readPresets() {
  return (await chrome.storage.local.get("presets")).presets;
}

export async function writePresets(presets) {
  await chrome.storage.local.set({ presets });
}

export function onPresetsChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.presets) callback();
  });
}

export const VERSION = chrome.runtime.getManifest().version;

export const ROW_REGEN = false;

export function openEditor() {
  chrome.runtime.openOptionsPage();
}

export const EXPORT_FILE = exportFile.canPickFolder ? exportFile : null;
