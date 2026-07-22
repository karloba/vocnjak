// Record form: one form for all six record types with a bulk tree selector.
// Routes: #/record/new (?type=&tree=) and #/record/:id/edit.

import { get, getAll, put, del, uid, getSetting } from '../db.js';
import { t } from '../i18n.js';
import { el, toast, confirmDialog, emptyState, speciesDot, navigate, todayISO } from '../ui.js';
import { RECORD_TYPES, RECORD_ICONS, CARE_SUBTYPES, PRUNE_KINDS, SEVERITIES, SPECIES, normalizeLayout } from '../constants.js';
import { getScope, clampScope, filterTreesByScope } from '../scope.js';

const REQUIRED_FIELDS = {
  spray: ['product'],
  harvest: ['quantityKg'],
  fertilize: ['product'],
  prune: [],
  care: [],
  observation: ['pestOrDisease'],
};

const FIELD_LABEL_KEYS = {
  product: 'rec.product',
  quantityKg: 'rec.quantityKg',
  pestOrDisease: 'rec.pestOrDisease',
};

function sortTrees(a, b) {
  return (a.row - b.row) || (a.position - b.position) || String(a.label).localeCompare(String(b.label));
}

export async function render(container, params) {
  const query = params.query || new URLSearchParams();
  const editing = Boolean(params.id);

  let record = null;
  if (editing) {
    record = await get('records', params.id);
    if (!record) {
      container.append(el('div', { class: 'card' }, t('rec.not_found')));
      return;
    }
  }

  // Selectable trees: alive ones in the current orchard scope, plus any tree
  // already on the record being edited (even if outside the scope).
  const layout = normalizeLayout(await getSetting('layout'));
  const scope = clampScope(getScope(), layout);
  const keepIds = new Set(editing ? record.treeIds || [] : []);
  const allTrees = await getAll('trees');
  const scopedIds = new Set(filterTreesByScope(allTrees, layout, scope).map((tree) => tree.id));
  const trees = allTrees
    .filter((tree) => (tree.status === 'alive' && scopedIds.has(tree.id)) || keepIds.has(tree.id))
    .sort(sortTrees);

  const title = el('h1', { class: 'page-title' }, editing ? t('rec.edit') : t('rec.new'));

  if (!trees.length) {
    container.append(title,
      emptyState('🌳', t('rec.no_trees_yet'), t('tree.add_first'), () => navigate('#/tree/new?bulk=1')));
    return;
  }

  // ----- state that survives type switches -----
  let type = editing
    ? record.type
    : (RECORD_TYPES.includes(query.get('type')) ? query.get('type') : 'spray');

  const vals = {
    product: '', dose: '', targetPest: '', phiDays: '',
    quantityKg: '', amount: '',
    pruneKind: PRUNE_KINDS[0], subtype: CARE_SUBTYPES[0],
    pestOrDisease: '', severity: 'medium',
    notes: '',
  };
  if (editing) {
    for (const k of Object.keys(vals)) {
      if (record[k] !== undefined && record[k] !== null) vals[k] = record[k];
    }
  }

  const selected = new Set();
  if (editing) {
    for (const id of record.treeIds || []) {
      if (trees.some((tree) => tree.id === id)) selected.add(id);
    }
  } else {
    const pre = query.get('tree');
    if (pre && trees.some((tree) => tree.id === pre)) selected.add(pre);
  }

  let qtyHint = null; // harvest-only hint, shown when >1 tree is selected

  // ----- input builders (all write into vals so switching type loses nothing) -----
  function field(labelKey, input, hintNode, full) {
    return el('label', { class: full ? 'field field-full' : 'field' },
      el('span', {}, t(labelKey)),
      input,
      hintNode || null,
    );
  }

  function textInput(key, placeholderKey) {
    return el('input', {
      type: 'text',
      value: vals[key],
      placeholder: placeholderKey ? t(placeholderKey) : null,
      dataset: { key },
      oninput: (e) => { vals[key] = e.target.value; },
    });
  }

  function numberInput(key, attrs) {
    return el('input', {
      type: 'number',
      ...attrs,
      value: vals[key],
      dataset: { key },
      oninput: (e) => { vals[key] = e.target.value; },
    });
  }

  function selectInput(key, options, prefix) {
    return el('select', { dataset: { key }, onchange: (e) => { vals[key] = e.target.value; } },
      options.map((o) => el('option', { value: o, selected: vals[key] === o }, t(`${prefix}.${o}`))));
  }

  // Date + notes are persistent nodes, so re-drawing type fields keeps their values.
  const dateInput = el('input', { type: 'date', required: true, value: editing ? record.date : todayISO() });
  const dateField = field('common.date', dateInput);
  const notesField = el('label', { class: 'field field-full' },
    el('span', {}, t('common.notes')),
    el('textarea', { oninput: (e) => { vals.notes = e.target.value; } }, vals.notes),
  );

  function buildTypeFields() {
    qtyHint = null;
    switch (type) {
      case 'spray':
        return [
          field('rec.product', textInput('product', 'rec.product_ph')),
          field('rec.dose', textInput('dose', 'rec.dose_ph')),
          field('rec.targetPest', textInput('targetPest', 'rec.targetPest_ph')),
          field('rec.phiDays', numberInput('phiDays', { min: 0, step: 1, inputmode: 'numeric' }),
            el('p', { class: 'hint' }, t('rec.phi_hint'))),
        ];
      case 'harvest':
        qtyHint = el('p', { class: 'hint' }, t('rec.quantity_multi_hint'));
        qtyHint.hidden = selected.size <= 1;
        return [
          field('rec.quantityKg', numberInput('quantityKg', { min: 0, step: 0.1, inputmode: 'decimal' }), qtyHint),
        ];
      case 'fertilize':
        return [
          field('rec.product', textInput('product', 'rec.product_ph')),
          field('rec.amount', textInput('amount', 'rec.amount_ph')),
        ];
      case 'prune':
        return [field('rec.pruneKind', selectInput('pruneKind', PRUNE_KINDS, 'prune'))];
      case 'care':
        return [field('rec.careSubtype', selectInput('subtype', CARE_SUBTYPES, 'care'))];
      case 'observation':
        return [
          field('rec.pestOrDisease', textInput('pestOrDisease', 'rec.targetPest_ph')),
          field('rec.severity', selectInput('severity', SEVERITIES, 'sev')),
        ];
      default:
        return [];
    }
  }

  const grid = el('div', { class: 'form-grid' });
  const formCard = el('div', { class: 'card' }, grid);

  function drawTypeFields() {
    grid.replaceChildren(dateField, ...buildTypeFields(), notesField);
  }
  drawTypeFields();

  function buildTypePicker() {
    const btns = RECORD_TYPES.map((tp) => el('button', {
      type: 'button',
      class: tp === type ? 'seg-btn seg-on' : 'seg-btn',
      onclick: () => {
        if (tp === type) return;
        type = tp;
        btns.forEach((b, i) => b.classList.toggle('seg-on', RECORD_TYPES[i] === type));
        drawTypeFields();
      },
    }, `${RECORD_ICONS[tp]} ${t(`type.${tp}`)}`));
    return el('div', { class: 'seg', style: 'margin-bottom:12px' }, btns);
  }

  // ----- tree selector -----
  const boxes = new Map(); // treeId -> checkbox element
  const chipDefs = [];     // { btn, ids }
  const counterStrong = el('strong', {}, '');

  function updateCounter() {
    counterStrong.textContent = t('rec.selected_count', { n: selected.size });
    if (qtyHint) qtyHint.hidden = selected.size <= 1;
  }

  function syncChips() {
    for (const { btn, ids } of chipDefs) {
      btn.classList.toggle('chip-on', ids.length > 0 && ids.every((id) => selected.has(id)));
    }
  }

  function syncAll() { syncChips(); updateCounter(); }

  // Group toggle chip: selects the whole group unless it is already fully selected.
  function groupChip(labelKids, ids) {
    const btn = el('button', {
      type: 'button',
      class: 'chip',
      onclick: () => {
        const allOn = ids.every((id) => selected.has(id));
        for (const id of ids) {
          if (allOn) selected.delete(id); else selected.add(id);
          const cb = boxes.get(id);
          if (cb) cb.checked = !allOn;
        }
        syncAll();
      },
    }, labelKids);
    chipDefs.push({ btn, ids });
    return btn;
  }

  function treeRow(tree) {
    const cb = el('input', {
      type: 'checkbox',
      checked: selected.has(tree.id),
      style: 'width:20px;height:20px;accent-color:var(--c-primary);flex-shrink:0',
      onchange: (e) => {
        if (e.target.checked) selected.add(tree.id); else selected.delete(tree.id);
        syncAll();
      },
    });
    boxes.set(tree.id, cb);
    return el('label', { class: 'row', style: 'min-height:44px;cursor:pointer' },
      cb,
      el('span', {}, tree.label),
      tree.variety ? el('span', { class: 'muted', style: 'font-size:13px' }, tree.variety) : null,
    );
  }

  function buildTreeSelector() {
    const counts = {};
    for (const tree of trees) counts[tree.species] = (counts[tree.species] || 0) + 1;

    const chips = el('div', { class: 'chips' },
      groupChip([`${t('common.all')} (${trees.length})`], trees.map((tree) => tree.id)),
      SPECIES.filter((s) => counts[s]).map((s) => groupChip(
        [speciesDot(s), `${t(`species.${s}`)} (${counts[s]})`],
        trees.filter((tree) => tree.species === s).map((tree) => tree.id),
      )),
    );

    const byRow = new Map();
    for (const tree of trees) {
      if (!byRow.has(tree.row)) byRow.set(tree.row, []);
      byRow.get(tree.row).push(tree);
    }
    const fold = el('details', { class: 'fold' },
      el('summary', {}, t('rec.by_row')),
      [...byRow.keys()].sort((a, b) => a - b).map((row) => [
        el('div', { class: 'section-title' }, t('map.row', { n: row })),
        byRow.get(row).map(treeRow),
      ]),
    );

    return el('div', { class: 'card' },
      el('div', { class: 'section-title', style: 'margin-top:0' }, t('rec.select_trees')),
      chips,
      fold,
    );
  }

  // Sticky live counter shown above the save row.
  const counterRow = el('div', {
    class: 'card row-between',
    style: 'position:sticky;bottom:calc(var(--tabbar-h) + 8px);z-index:5',
  }, counterStrong);

  // ----- validate / collect / persist -----
  function validate() {
    if (!selected.size) {
      toast(t('rec.no_trees_selected'), 'err');
      return false;
    }
    if (!dateInput.value) {
      dateInput.focus();
      toast(t('common.date'), 'err');
      return false;
    }
    for (const key of REQUIRED_FIELDS[type] || []) {
      const bad = key === 'quantityKg'
        ? (String(vals.quantityKg).trim() === ''
          || Number.isNaN(Number(vals.quantityKg))
          || Number(vals.quantityKg) < 0)
        : !String(vals[key] ?? '').trim();
      if (bad) {
        const input = grid.querySelector(`[data-key="${key}"]`);
        if (input) input.focus();
        toast(t(FIELD_LABEL_KEYS[key] || 'common.error'), 'err');
        return false;
      }
    }
    return true;
  }

  // Builds a fresh record containing only the fields that belong to the current type.
  function collect() {
    const base = {
      id: editing ? record.id : uid(),
      type,
      date: dateInput.value,
      treeIds: trees.filter((tree) => selected.has(tree.id)).map((tree) => tree.id),
      notes: String(vals.notes).trim(),
    };
    if (type === 'spray') {
      const phi = String(vals.phiDays).trim();
      return {
        ...base,
        product: String(vals.product).trim(),
        dose: String(vals.dose).trim(),
        targetPest: String(vals.targetPest).trim(),
        phiDays: phi === '' || Number.isNaN(Number(phi)) ? null : Math.max(0, Number(phi)),
      };
    }
    if (type === 'harvest') return { ...base, quantityKg: Number(vals.quantityKg) };
    if (type === 'fertilize') {
      return { ...base, product: String(vals.product).trim(), amount: String(vals.amount).trim() };
    }
    if (type === 'prune') return { ...base, pruneKind: vals.pruneKind };
    if (type === 'care') return { ...base, subtype: vals.subtype };
    if (type === 'observation') {
      return { ...base, pestOrDisease: String(vals.pestOrDisease).trim(), severity: vals.severity };
    }
    return base;
  }

  let busy = false; // double-tap guard: a second Save/Delete during the write is ignored

  async function save() {
    if (busy || !validate()) return;
    busy = true;
    try {
      await put('records', collect());
      toast(t('common.saved'));
      const backTree = query.get('tree');
      if (backTree) navigate(`#/tree/${backTree}`);
      else if (editing) history.back();
      else navigate('#/');
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (busy) return;
    if (!(await confirmDialog(t('rec.delete_confirm'), { danger: true }))) return;
    busy = true;
    try {
      await del('records', record.id);
      toast(t('common.deleted'));
      history.back();
    } finally {
      busy = false;
    }
  }

  const actions = el('div', { class: 'btn-row' },
    editing ? el('button', { type: 'button', class: 'btn btn-danger', onclick: remove }, t('common.delete')) : null,
    el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => history.back() }, t('common.cancel')),
    el('button', { type: 'button', class: 'btn btn-primary', onclick: save }, t('common.save')),
  );

  const parts = [title];
  if (!editing) parts.push(buildTypePicker());
  parts.push(formCard, buildTreeSelector(), counterRow, actions);
  container.append(...parts);
  syncAll();
}
