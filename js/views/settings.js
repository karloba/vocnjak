// Settings: language switch, orchard layout editor, backup export/import, app info.

import { getSetting, setSetting } from '../db.js';
import { t, getLang, setLang } from '../i18n.js';
import { el, toast, confirmDialog, navigate } from '../ui.js';
import { APP_VERSION, DEFAULT_LAYOUT } from '../constants.js';
import { exportBackup, importBackup, exportHarvestCSV } from '../backup.js';

export async function render(container) {
  const saved = await getSetting('layout');
  // Local editable copy of the layout — persisted only when Save is tapped.
  const rows = ((saved && Array.isArray(saved.rows) && saved.rows.length) ? saved.rows : DEFAULT_LAYOUT.rows)
    .map((r) => ({ number: Number(r.number), positions: Number(r.positions) || 10 }));

  container.append(el('h1', { class: 'page-title' }, t('set.title')));

  // ---------- Language ----------
  container.append(
    el('div', { class: 'section-title' }, t('set.language')),
    el('div', { class: 'card' },
      el('div', { class: 'seg' },
        [['en', 'set.lang_en'], ['hr', 'set.lang_hr']].map(([code, label]) => el('button', {
          class: `seg-btn${getLang() === code ? ' seg-on' : ''}`,
          onclick: () => setLang(code), // app.js re-renders nav + view on langchange
        }, t(label))),
      ),
    ),
  );

  // ---------- Orchard layout ----------
  const layoutHost = el('div');

  function clampPositions(v) {
    return Math.min(60, Math.max(1, Math.round(Number(v)) || 10));
  }

  function drawLayout() {
    layoutHost.innerHTML = '';
    layoutHost.append(
      ...rows.map((row) => el('div', { class: 'row', style: 'margin-bottom:8px' },
        el('span', {}, t('map.row', { n: row.number })),
        el('input', {
          type: 'number',
          min: '1',
          max: '60',
          value: row.positions,
          style: 'width:90px;flex:0 0 auto',
          oninput: (e) => { row.positions = e.target.value; },
        }),
        el('span', { class: 'muted' }, t('set.positions')),
      )),
      el('div', { class: 'btn-row' },
        el('button', {
          class: 'btn btn-ghost btn-sm',
          onclick: () => {
            const last = rows.length ? rows[rows.length - 1].number : 0;
            rows.push({ number: last + 1, positions: 10 });
            drawLayout();
          },
        }, t('set.add_row')),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          disabled: rows.length <= 1,
          onclick: () => { rows.pop(); drawLayout(); },
        }, t('set.remove_row')),
        el('button', {
          class: 'btn btn-primary btn-sm',
          onclick: async () => {
            try {
              for (const row of rows) row.positions = clampPositions(row.positions);
              await setSetting('layout', { rows: rows.map((r) => ({ number: r.number, positions: r.positions })) });
              drawLayout();
              toast(t('set.layout_saved'));
            } catch {
              toast(t('common.error'), 'err');
            }
          },
        }, t('common.save')),
      ),
    );
  }

  container.append(
    el('div', { class: 'section-title' }, t('set.layout')),
    el('div', { class: 'card' },
      el('p', { class: 'hint', style: 'margin:0 0 10px' }, t('set.layout_hint')),
      layoutHost,
    ),
  );
  drawLayout();

  // ---------- Backup ----------
  const photosCheck = el('input', { type: 'checkbox', checked: true });

  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    style: 'display:none',
    onchange: async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = ''; // allow re-picking the same file later
      if (!file) return;
      const ok = await confirmDialog(t('set.import_confirm'), { danger: true });
      if (!ok) return;
      try {
        await importBackup(file);
        toast(t('set.import_done'));
        navigate('#/');
      } catch {
        toast(t('set.import_bad_file'), 'err');
      }
    },
  });

  container.append(
    el('div', { class: 'section-title' }, t('set.backup')),
    el('div', { class: 'card' },
      el('p', { class: 'hint', style: 'margin:0 0 12px' }, t('set.backup_hint')),
      el('label', { class: 'row', style: 'margin-bottom:12px' }, photosCheck, t('set.export_photos')),
      el('button', {
        class: 'btn btn-primary btn-block',
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            await exportBackup({ includePhotos: photosCheck.checked });
            toast(t('set.export_done'));
          } catch {
            toast(t('common.error'), 'err');
          }
          btn.disabled = false;
        },
      }, t('set.export')),
      fileInput,
      el('button', {
        class: 'btn btn-ghost btn-block',
        style: 'margin-top:10px',
        onclick: () => fileInput.click(),
      }, t('set.import')),
      el('button', {
        class: 'btn btn-ghost btn-block',
        style: 'margin-top:10px',
        onclick: async () => {
          try {
            await exportHarvestCSV();
          } catch {
            toast(t('common.error'), 'err');
          }
        },
      }, t('set.csv')),
      el('p', { class: 'hint' }, t('set.csv_hint')),
    ),
  );

  // ---------- Data ----------
  const dataCard = el('div', { class: 'card' });
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      dataCard.append(el('div', { class: 'row-between', style: 'padding:4px 0' },
        el('span', {}, t('set.storage')),
        el('span', { class: 'muted' }, `${((est.usage || 0) / 1048576).toLocaleString(getLang() === 'hr' ? 'hr-HR' : 'en-GB', { maximumFractionDigits: 1 })} MB`),
      ));
    } catch {
      // API unavailable or failed — skip the storage line entirely
    }
  }
  dataCard.append(el('div', { class: 'row-between', style: 'padding:4px 0' },
    el('span', {}, t('set.version')),
    el('span', { class: 'muted' }, APP_VERSION),
  ));

  container.append(el('div', { class: 'section-title' }, t('set.data')), dataCard);
}
