// Tree form: single add (#/tree/new), bulk add (#/tree/new?bulk=1), edit (#/tree/:id/edit).

import { get, getAll, put, bulkPut, uid, deleteTreeCascade } from '../db.js';
import { t } from '../i18n.js';
import { el, toast, confirmDialog, navigate } from '../ui.js';
import { SPECIES, STATUSES } from '../constants.js';

const currentYear = () => new Date().getFullYear();

// Double-tap guard shared by all save/delete paths in this view: the uniqueness
// checks read the DB before writing, so two overlapping saves must not race.
let busy = false;
async function guarded(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } finally {
    busy = false;
  }
}

function intVal(input, fallback) {
  const n = parseInt(input.value, 10);
  return Number.isFinite(n) ? n : fallback;
}

function field(labelText, control, { full = false } = {}) {
  return el('label', { class: full ? 'field field-full' : 'field' },
    el('span', {}, labelText),
    control,
  );
}

function makeSelect(values, keyPrefix, selected) {
  const sel = el('select', {}, values.map((v) => el('option', { value: v }, t(`${keyPrefix}.${v}`))));
  sel.value = selected;
  return sel;
}

// Shared shell: .card form with a .form-grid and Cancel / Save btn-row.
function buildForm(fieldNodes, onSave) {
  return el('form', {
    class: 'card',
    novalidate: 'novalidate',
    onsubmit: (e) => { e.preventDefault(); onSave(); },
  },
    el('div', { class: 'form-grid' }, fieldNodes),
    el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => history.back() }, t('common.cancel')),
      el('button', { type: 'submit', class: 'btn btn-primary' }, t('common.save')),
    ),
  );
}

function alivePositionsInRow(trees, row) {
  return new Set(
    trees
      .filter((tr) => tr.status === 'alive' && Number(tr.row) === row)
      .map((tr) => Number(tr.position)),
  );
}

function firstFreePosition(trees, row) {
  const occupied = alivePositionsInRow(trees, row);
  let p = 1;
  while (occupied.has(p)) p++;
  return p;
}

// Inputs + field nodes shared by single-new and edit; status only when editing.
function treeFields(tree) {
  const inputs = {
    label: el('input', { type: 'text', required: true, placeholder: t('tree.label_hint'), value: tree ? tree.label : '' }),
    species: makeSelect(SPECIES, 'species', tree ? tree.species : SPECIES[0]),
    variety: el('input', { type: 'text', placeholder: t('tree.variety_hint'), value: (tree && tree.variety) || '' }),
    plantedYear: el('input', { type: 'number', min: 2000, max: currentYear(), value: (tree && tree.plantedYear) || currentYear() }),
    rootstock: el('input', { type: 'text', value: (tree && tree.rootstock) || '' }),
    row: el('input', { type: 'number', min: 1, value: (tree && tree.row) || 1 }),
    position: el('input', { type: 'number', min: 1, value: (tree && tree.position) || 1 }),
    notes: el('textarea', { value: (tree && tree.notes) || '' }),
  };
  if (tree) inputs.status = makeSelect(STATUSES, 'status', tree.status || 'alive');

  const nodes = [
    field(t('tree.label'), inputs.label),
    field(t('tree.species'), inputs.species),
    field(t('tree.variety'), inputs.variety),
    field(t('tree.plantedYear'), inputs.plantedYear),
    field(t('tree.rootstock'), inputs.rootstock),
    field(t('tree.row'), inputs.row),
    field(t('tree.position'), inputs.position),
  ];
  if (inputs.status) nodes.push(field(t('tree.status'), inputs.status));
  nodes.push(field(t('common.notes'), inputs.notes, { full: true }));

  return { inputs, nodes };
}

function saveTree(existing, inputs) {
  return guarded(() => saveTreeInner(existing, inputs));
}

async function saveTreeInner(existing, inputs) {
  const label = inputs.label.value.trim();
  if (!label) {
    toast(t('tree.label_required'), 'err');
    return;
  }

  const all = await getAll('trees');
  const meId = existing ? existing.id : null;

  if (all.some((tr) => tr.id !== meId && String(tr.label).trim().toLowerCase() === label.toLowerCase())) {
    toast(t('tree.label_taken'), 'err');
    return;
  }

  const row = Math.max(1, intVal(inputs.row, 1));
  const position = Math.max(1, intVal(inputs.position, 1));
  const status = inputs.status ? inputs.status.value : 'alive';

  if (status === 'alive'
    && all.some((tr) => tr.id !== meId && tr.status === 'alive'
      && Number(tr.row) === row && Number(tr.position) === position)) {
    toast(t('tree.pos_taken', { row, pos: position }), 'err');
    return;
  }

  const tree = {
    id: meId || uid(),
    label,
    species: inputs.species.value,
    variety: inputs.variety.value.trim(),
    plantedYear: Math.min(currentYear(), Math.max(2000, intVal(inputs.plantedYear, currentYear()))),
    rootstock: inputs.rootstock.value.trim(),
    row,
    position,
    status,
    notes: inputs.notes.value.trim(),
  };
  await put('trees', tree);
  toast(t('common.saved'));
  navigate(existing ? `#/tree/${tree.id}` : '#/trees');
}

// Cascade delete: solo records removed, shared records drop the id, photos and
// the tree itself deleted — all in one transaction (deleteTreeCascade).
async function deleteTree(tree) {
  const ok = await confirmDialog(t('tree.delete_confirm'), { danger: true });
  if (!ok) return;
  await guarded(async () => {
    await deleteTreeCascade(tree.id);
    toast(t('common.deleted'));
    navigate('#/trees');
  });
}

async function renderSingle(container) {
  const { inputs, nodes } = treeFields(null);
  container.append(
    el('h1', { class: 'page-title' }, t('tree.new')),
    buildForm(nodes, () => saveTree(null, inputs)),
  );
}

async function renderEdit(container, id) {
  const tree = await get('trees', id);
  if (!tree) {
    container.append(el('div', { class: 'card' }, t('tree.not_found')));
    return;
  }
  const { inputs, nodes } = treeFields(tree);
  container.append(
    el('h1', { class: 'page-title' }, t('tree.edit')),
    buildForm(nodes, () => saveTree(tree, inputs)),
    el('button', { class: 'btn btn-danger btn-block', onclick: () => deleteTree(tree) }, t('common.delete')),
  );
}

function saveBulk(inputs) {
  return guarded(() => saveBulkInner(inputs));
}

async function saveBulkInner(inputs) {
  const trees = await getAll('trees');
  const row = Math.max(1, intVal(inputs.row, 1));
  const count = Math.min(50, Math.max(1, intVal(inputs.count, 5)));
  const start = Math.max(1, intVal(inputs.startPosition, firstFreePosition(trees, row)));
  const plantedYear = Math.min(currentYear(), Math.max(2000, intVal(inputs.plantedYear, currentYear())));

  const occupied = alivePositionsInRow(trees, row);
  const takenLabels = new Set(trees.map((tr) => String(tr.label).trim().toLowerCase()));

  const batch = [];
  let pos = start;
  while (batch.length < count) {
    if (!occupied.has(pos)) {
      const base = `R${row}-${String(pos).padStart(2, '0')}`;
      let label = base;
      let n = 2;
      while (takenLabels.has(label.toLowerCase())) label = `${base}-${n++}`;
      takenLabels.add(label.toLowerCase());
      batch.push({
        id: uid(),
        label,
        species: inputs.species.value,
        variety: inputs.variety.value.trim(),
        plantedYear,
        rootstock: inputs.rootstock.value.trim(),
        row,
        position: pos,
        status: 'alive',
        notes: '',
      });
    }
    pos++;
  }

  await bulkPut('trees', batch);
  toast(t('tree.bulk_added', { n: batch.length }));
  navigate('#/trees');
}

async function renderBulk(container) {
  const trees = await getAll('trees');

  const inputs = {
    species: makeSelect(SPECIES, 'species', SPECIES[0]),
    variety: el('input', { type: 'text', placeholder: t('tree.variety_hint') }),
    plantedYear: el('input', { type: 'number', min: 2000, max: currentYear(), value: currentYear() }),
    rootstock: el('input', { type: 'text' }),
    row: el('input', { type: 'number', min: 1, value: 1 }),
    startPosition: el('input', { type: 'number', min: 1, value: firstFreePosition(trees, 1) }),
    count: el('input', { type: 'number', min: 1, max: 50, value: 5 }),
  };
  // Changing the row re-suggests the first free position in that row.
  inputs.row.addEventListener('input', () => {
    inputs.startPosition.value = firstFreePosition(trees, Math.max(1, intVal(inputs.row, 1)));
  });

  const nodes = [
    field(t('tree.species'), inputs.species),
    field(t('tree.variety'), inputs.variety),
    field(t('tree.plantedYear'), inputs.plantedYear),
    field(t('tree.rootstock'), inputs.rootstock),
    field(t('tree.row'), inputs.row),
    field(t('tree.startPosition'), inputs.startPosition),
    field(t('tree.count'), inputs.count),
  ];

  container.append(
    el('h1', { class: 'page-title' }, t('tree.bulk_add')),
    el('p', { class: 'hint', style: 'margin:0 0 12px' }, t('tree.bulk_hint')),
    buildForm(nodes, () => saveBulk(inputs)),
  );
}

export async function render(container, params) {
  if (params.id) return renderEdit(container, params.id);
  if (params.query && params.query.get('bulk')) return renderBulk(container);
  return renderSingle(container);
}
