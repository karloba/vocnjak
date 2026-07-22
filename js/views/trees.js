// Trees list: search, species filter chips, sorted by row/position.

import { getAll, getSetting } from '../db.js';
import { t } from '../i18n.js';
import { el, emptyState, speciesDot, navigate, sheet } from '../ui.js';
import { SPECIES, normalizeLayout } from '../constants.js';
import { getScope, clampScope, filterTreesByScope } from '../scope.js';

const currentYear = () => new Date().getFullYear();

function treeAge(tree) {
  return Math.max(1, currentYear() - (tree.plantedYear || currentYear()) + 1);
}

function sortTrees(a, b) {
  return (a.row - b.row) || (a.position - b.position) || String(a.label).localeCompare(String(b.label));
}

export async function render(container) {
  const layout = normalizeLayout(await getSetting('layout'));
  const scope = clampScope(getScope(), layout);
  const trees = filterTreesByScope(await getAll('trees'), layout, scope).sort(sortTrees);

  let query = '';
  let speciesFilter = null; // null = all

  const addSheet = () => sheet(t('common.add'), [
    { icon: '🌱', label: t('tree.add_single'), onPick: () => navigate('#/tree/new') },
    { icon: '🌳', label: t('tree.bulk_add'), onPick: () => navigate('#/tree/new?bulk=1') },
  ]);

  const head = el('div', { class: 'page-head' },
    el('h1', { class: 'page-title' }, t('nav.trees')),
    el('button', { class: 'btn btn-primary btn-sm', onclick: addSheet }, `+ ${t('common.add')}`),
  );

  if (!trees.length) {
    container.append(head, emptyState('🌳', t('tree.none_yet'), t('tree.add_first'), () => navigate('#/tree/new?bulk=1')));
    return;
  }

  const search = el('div', { class: 'searchbar' },
    el('input', {
      type: 'search',
      placeholder: t('tree.search_ph'),
      oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); },
    }),
  );

  // Species chips with counts; only species that exist in the orchard
  const counts = {};
  for (const tree of trees) counts[tree.species] = (counts[tree.species] || 0) + 1;
  const chips = el('div', { class: 'chips' },
    el('button', {
      class: 'chip chip-on',
      onclick: (e) => { speciesFilter = null; setChip(e.currentTarget); },
    }, `${t('common.all')} (${trees.length})`),
    SPECIES.filter((s) => counts[s]).map((s) => el('button', {
      class: 'chip',
      onclick: (e) => { speciesFilter = s; setChip(e.currentTarget); },
    }, speciesDot(s), `${t(`species.${s}`)} (${counts[s]})`)),
  );

  function setChip(target) {
    chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('chip-on'));
    target.classList.add('chip-on');
    draw();
  }

  const listHost = el('div');

  function draw() {
    listHost.innerHTML = '';
    const shown = trees.filter((tree) => {
      if (speciesFilter && tree.species !== speciesFilter) return false;
      if (query) {
        const hay = `${tree.label} ${tree.variety || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    if (!shown.length) {
      listHost.append(el('p', { class: 'muted', style: 'text-align:center;padding:24px 0' }, t('common.none')));
      return;
    }
    listHost.append(
      el('p', { class: 'hint' }, t('tree.count_label', { n: shown.length })),
      el('div', { class: 'list' },
        shown.map((tree) => el('a', { class: 'list-item', href: `#/tree/${tree.id}` },
          speciesDot(tree.species),
          el('div', { class: 'li-main' },
            el('div', { class: 'li-title' }, tree.label),
            el('div', { class: 'li-sub' },
              [t(`species.${tree.species}`), tree.variety, t('tree.age_value', { n: treeAge(tree) })]
                .filter(Boolean).join(' · ')),
          ),
          el('div', { class: 'li-side' },
            tree.status !== 'alive'
              ? el('span', { class: `badge badge-${tree.status}` }, t(`status.${tree.status}`))
              : `R${tree.row} · ${tree.position}`,
          ),
        )),
      ),
    );
  }

  container.append(head, search, chips, listHost);
  draw();
}
