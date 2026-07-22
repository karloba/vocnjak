// Settings: language switch, orchard layout editor, backup export/import, app info.

import { getSetting, setSetting } from '../db.js';
import { t, getLang, setLang } from '../i18n.js';
import { el, toast, confirmDialog, navigate } from '../ui.js';
import { APP_VERSION, normalizeLayout } from '../constants.js';
import { exportBackup, importBackup, exportHarvestCSV } from '../backup.js';

export async function render(container) {
  // Local editable copy of the layout — persisted only when Save is tapped.
  const { areas, rows } = normalizeLayout(await getSetting('layout'));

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

  const areaName = (i) => areas[i].name.trim() || t('map.area_fallback', { n: i + 1 });

  function drawLayout() {
    layoutHost.innerHTML = '';

    const rowLine = (row) => el('div', { class: 'row', style: 'margin-bottom:8px' },
      el('span', { style: 'flex:0 0 auto' }, t('map.row', { n: row.number })),
      el('input', {
        type: 'number',
        min: '1',
        max: '60',
        value: row.positions,
        style: 'width:80px;flex:0 0 auto',
        oninput: (e) => { row.positions = e.target.value; },
      }),
      el('span', { class: 'muted', style: 'flex:0 0 auto' }, t('set.positions')),
      areas.length > 1 ? el('select', {
        'aria-label': t('set.area'),
        style: 'flex:1;min-width:104px',
        onchange: (e) => { row.area = Number(e.target.value); drawLayout(); },
      }, areas.map((a, i) => el('option', { value: i, selected: row.area === i }, areaName(i))))
        : el('span', { style: 'flex:1' }),
      el('button', {
        class: 'btn-icon',
        'aria-label': t('common.delete'),
        disabled: rows.length <= 1,
        onclick: () => { rows.splice(rows.indexOf(row), 1); drawLayout(); },
      }, '✕'),
    );

    // One block per orchard: name, its rows, its own "add row" button — so a
    // new row always lands in the orchard it was added under.
    areas.forEach((area, ai) => {
      layoutHost.append(
        el('div', { class: 'row', style: ai > 0 ? 'margin:16px 0 8px' : 'margin-bottom:8px' },
          areas.length > 1 ? el('span', { class: 'muted', style: 'flex:0 0 auto' }, `${ai + 1}.`) : null,
          el('input', {
            type: 'text',
            value: area.name,
            placeholder: t('set.area_name_ph'),
            oninput: (e) => { area.name = e.target.value; },
          }),
        ),
        ...rows.filter((r) => r.area === ai).map(rowLine),
        el('div', { class: 'row', style: 'margin-bottom:4px;justify-content:flex-end' },
          el('button', {
            class: 'btn btn-ghost btn-sm',
            onclick: () => {
              const next = rows.length ? Math.max(...rows.map((r) => r.number)) + 1 : 1;
              rows.push({ number: next, positions: 10, area: ai });
              drawLayout();
            },
          }, t('set.add_row')),
        ),
      );
    });

    layoutHost.append(
      el('div', { class: 'btn-row' },
        el('button', {
          class: 'btn btn-ghost btn-sm',
          onclick: () => { areas.push({ name: '' }); drawLayout(); },
        }, t('set.add_area')),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          disabled: areas.length <= 1,
          onclick: () => {
            areas.pop();
            for (const row of rows) if (row.area >= areas.length) row.area = areas.length - 1;
            drawLayout();
          },
        }, t('set.remove_area')),
        el('button', {
          class: 'btn btn-primary btn-sm',
          onclick: async () => {
            try {
              for (const row of rows) row.positions = clampPositions(row.positions);
              await setSetting('layout', {
                areas: areas.map((a) => ({ name: a.name.trim() })),
                rows: rows.map((r) => ({ number: r.number, positions: r.positions, area: r.area || 0 })),
              });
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
