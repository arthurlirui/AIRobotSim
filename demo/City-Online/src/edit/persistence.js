// Scene persistence — JSON export/import plus a localStorage draft so work
// survives a page reload.

import { serializeModel, deserializeModel } from '../city/model.js';

const DRAFT_KEY = 'city-online.draft';

export function exportCity(model) {
  const json = JSON.stringify(serializeModel(model), null, 1);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${model.name.replace(/[^\w-]+/g, '_') || 'city'}.city.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importCityFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(deserializeModel(JSON.parse(reader.result)));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsText(file);
  });
}

let draftTimer = null;
export function saveDraft(model) {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(serializeModel(model)));
    } catch {
      // quota exceeded — drafts are best-effort
    }
  }, 1200);
}

export function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return deserializeModel(JSON.parse(raw));
  } catch {
    return null;
  }
}
