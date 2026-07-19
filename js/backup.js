// Backup / restore / CSV export. Used by the Settings view (which owns all
// confirm dialogs and toasts) — these functions just do the work.

import { getAll, replaceAll, setSetting } from './db.js';
import { t, getLang } from './i18n.js';
import { todayISO } from './ui.js';

// ---------- shared download helper ----------

function download(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revoke so slow browsers (iOS Safari) finish reading the blob first.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// ---------- backup export ----------

export async function exportBackup({ includePhotos = true } = {}) {
  const [trees, records, settings, rawPhotos] = await Promise.all([
    getAll('trees'),
    getAll('records'),
    getAll('settings'),
    getAll('photos'),
  ]);

  // photos: null (NOT []) marks "photos deliberately excluded", so importing
  // this backup later leaves the photo library alone instead of wiping it.
  let photos = null;
  if (includePhotos) {
    photos = await Promise.all(rawPhotos.map(async (p) => ({
      id: p.id,
      treeId: p.treeId,
      recordId: p.recordId ?? null,
      caption: p.caption || '',
      createdAt: p.createdAt,
      dataUrl: await blobToDataURL(p.blob),
    })));
  }

  const data = {
    app: 'vocnjak',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    trees,
    records,
    settings,
    photos,
  };

  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  download(`vocnjak-${todayISO()}.backup.json`, blob);
  await setSetting('lastBackup', new Date().toISOString());

  return { trees: trees.length, records: records.length, photos: photos ? photos.length : 0 };
}

// ---------- backup import ----------

// The CALLER shows the "this replaces everything" confirm dialog first.
export async function importBackup(file) {
  const text = await file.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('invalid');
  }
  if (!data || data.app !== 'vocnjak' || !Array.isArray(data.trees)) {
    throw new Error('invalid');
  }

  const trees = data.trees;
  const records = Array.isArray(data.records) ? data.records : [];
  const settings = Array.isArray(data.settings) ? data.settings : [];
  // photos === null/undefined -> the backup was made "without photos": keep the
  // current photo library instead of replacing it with nothing.
  const keepPhotos = !Array.isArray(data.photos);
  const rawPhotos = keepPhotos ? [] : data.photos;

  const photos = await Promise.all(rawPhotos.map(async (p) => ({
    id: p.id,
    treeId: p.treeId,
    recordId: p.recordId ?? null,
    caption: p.caption || '',
    createdAt: p.createdAt,
    blob: await fetch(p.dataUrl).then((r) => r.blob()),
  })));

  await replaceAll({ trees, records, photos, settings }, { keepPhotos });

  return { trees: trees.length, records: records.length, photos: photos.length };
}

// ---------- harvest CSV export ----------

// Semicolon separator + UTF-8 BOM = opens correctly in Croatian Excel.
function csvField(value) {
  const s = String(value ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function fmtCsvKg(n) {
  const num = Math.round((Number(n) || 0) * 100) / 100;
  const s = String(num);
  return getLang() === 'hr' ? s.replace('.', ',') : s;
}

export async function exportHarvestCSV() {
  const [trees, records] = await Promise.all([getAll('trees'), getAll('records')]);
  const byId = new Map(trees.map((tree) => [tree.id, tree]));

  const harvests = records
    .filter((r) => r.type === 'harvest')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const header = [
    t('common.date'),
    t('tree.many'),
    t('tree.species'),
    t('tree.variety'),
    t('rec.quantityKg'),
  ];

  const lines = [header.map(csvField).join(';')];
  for (const r of harvests) {
    const recTrees = (r.treeIds || []).map((id) => byId.get(id)).filter(Boolean);
    if (!recTrees.length) {
      lines.push([r.date || '', '', '', '', fmtCsvKg(r.quantityKg)].map(csvField).join(';'));
      continue;
    }
    // Mixed-species group harvest: one row per species, quantity split evenly
    // per tree (same rule as the dashboard's yield table).
    const groups = new Map();
    for (const tree of recTrees) {
      if (!groups.has(tree.species)) groups.set(tree.species, []);
      groups.get(tree.species).push(tree);
    }
    for (const [species, gTrees] of groups) {
      const qty = ((Number(r.quantityKg) || 0) * gTrees.length) / recTrees.length;
      const varieties = [...new Set(gTrees.map((tree) => tree.variety).filter(Boolean))].join(' / ');
      lines.push([
        r.date || '',
        gTrees.map((tree) => tree.label).join(' + '),
        t(`species.${species}`),
        varieties,
        fmtCsvKg(qty),
      ].map(csvField).join(';'));
    }
  }

  const BOM = String.fromCharCode(0xFEFF); // '﻿' — makes Excel read the file as UTF-8
  const blob = new Blob([BOM + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  download(`vocnjak-harvests-${todayISO()}.csv`, blob);

  return harvests.length;
}
