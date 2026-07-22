// Dashboard (home): stats, karenca warnings, backup nudge, quick add,
// current-year yield by species, recent activity.

import { getAll, getSetting } from '../db.js';
import { t, getLang, formatDate } from '../i18n.js';
import { el, emptyState, speciesDot, navigate, fmtKg, todayISO, addDaysISO } from '../ui.js';
import { RECORD_ICONS, SPECIES, normalizeLayout } from '../constants.js';
import { getScope, clampScope, filterTreesByScope } from '../scope.js';

function recordSummary(r) {
  switch (r.type) {
    case 'harvest': return fmtKg(r.quantityKg);
    case 'spray': return r.product || '';
    case 'fertilize': return r.product || '';
    case 'prune': return r.pruneKind ? t(`prune.${r.pruneKind}`) : '';
    case 'care': return r.subtype ? t(`care.${r.subtype}`) : '';
    case 'observation': return r.pestOrDisease || '';
    default: return '';
  }
}

// Local "YYYY-MM-DD" of an ISO datetime string.
function dayOf(isoDateTime) {
  const d = new Date(isoDateTime);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function render(container) {
  const layout = normalizeLayout(await getSetting('layout'));
  const scope = clampScope(getScope(), layout);
  const allTrees = await getAll('trees');
  const trees = filterTreesByScope(allTrees, layout, scope);
  const scopedIds = new Set(trees.map((tree) => tree.id));
  const allRecords = await getAll('records');
  // In a scoped view, a record counts if it touches at least one scoped tree.
  const records = scope === null
    ? allRecords
    : allRecords.filter((r) => (r.treeIds || []).some((id) => scopedIds.has(id)));
  const lastBackup = await getSetting('lastBackup');

  const year = new Date().getFullYear();
  const today = todayISO();
  const treeMap = new Map(allTrees.map((tree) => [tree.id, tree]));

  // ----- 1. Stats -----
  const aliveCount = trees.filter((tree) => tree.status === 'alive').length;
  const harvestsThisYear = records.filter(
    (r) => r.type === 'harvest' && String(r.date || '').startsWith(`${year}-`),
  );
  // Scoped view: a cross-orchard harvest contributes only its scoped trees' share.
  const yieldTotal = harvestsThisYear.reduce((sum, r) => {
    if (scope === null) return sum + (Number(r.quantityKg) || 0);
    const found = (r.treeIds || []).map((id) => treeMap.get(id)).filter(Boolean);
    if (!found.length) return sum;
    const share = (Number(r.quantityKg) || 0) / found.length;
    return sum + share * found.filter((tree) => scopedIds.has(tree.id)).length;
  }, 0);

  const statTile = (num, label) => el('div', { class: 'stat-tile' },
    el('div', { class: 'stat-num' }, num),
    el('div', { class: 'stat-label' }, label),
  );
  container.append(el('div', { class: 'stat-grid' },
    statTile(aliveCount, t('dash.stat_trees')),
    statTile(records.length, t('dash.stat_records')),
    statTile(fmtKg(yieldTotal), t('dash.stat_yield', { year })),
  ));

  // ----- 2. Active pre-harvest intervals (karenca) -----
  const activePhis = records
    .filter((r) => r.type === 'spray' && typeof r.phiDays === 'number'
      && !Number.isNaN(r.phiDays) && r.date)
    .map((r) => ({ record: r, safeDate: addDaysISO(r.date, r.phiDays) }))
    .filter((x) => x.safeDate >= today)
    .sort((a, b) => (a.safeDate < b.safeDate ? -1 : a.safeDate > b.safeDate ? 1 : 0));

  if (activePhis.length) {
    container.append(el('div', { class: 'warn-card' },
      el('p', { class: 'warn-title' }, '⚠️', t('dash.karenca_title')),
      el('ul', {},
        activePhis.map(({ record, safeDate }) => el('li', {},
          t('dash.karenca_item', { product: record.product || '', date: formatDate(safeDate) })
            + ' · ' + t('rec.trees_count', {
              n: scope === null
                ? (record.treeIds || []).length
                : (record.treeIds || []).filter((id) => scopedIds.has(id)).length,
            }),
        )),
      ),
    ));
  }

  // ----- 3. Backup nudge -----
  if (lastBackup) {
    const backupDay = dayOf(lastBackup);
    const n = Math.round((Date.parse(today) - Date.parse(backupDay)) / 86400000);
    // Croatian: numbers ending in 1 (except 11) take the singular "dan".
    const hrSingular = getLang() === 'hr' && n % 10 === 1 && n % 100 !== 11;
    const when = backupDay === today ? t('common.today')
      : n === 1 ? t('dash.yesterday')
        : t(hrSingular ? 'dash.days_ago_one' : 'dash.days_ago', { n });
    container.append(el('p', { class: 'hint' }, t('dash.backup_last', { when })));
  } else if (trees.length) {
    container.append(el('p', { class: 'hint' }, t('dash.backup_never')));
  }

  // Fresh orchard: nothing at all yet -> invite, skip the remaining sections.
  if (!records.length && !trees.length) {
    container.append(emptyState('🍏', t('dash.no_activity'), t('tree.add_first'),
      () => navigate('#/tree/new?bulk=1')));
    return;
  }

  // ----- 4. Quick add -----
  container.append(
    el('h2', { class: 'section-title' }, t('dash.quick_add')),
    el('div', { class: 'chips' },
      ['spray', 'harvest', 'observation'].map((type) => el('button', {
        class: 'chip',
        onclick: () => navigate(`#/record/new?type=${type}`),
      }, RECORD_ICONS[type], t(`type.${type}`))),
    ),
  );

  // ----- 5. Yield by species (current year), split per orchard area -----
  if (trees.length) {
    container.append(el('h2', { class: 'section-title' }, t('dash.yield_year', { year })));
    const rowToArea = new Map(layout.rows.map((r) => [r.number, r.area]));
    const areaOf = (tree) => rowToArea.get(Number(tree.row)) ?? 0;
    const areaName = (i) => layout.areas[i].name || t('map.area_fallback', { n: i + 1 });
    // When scoped to one orchard the split headings are redundant.
    const multiArea = scope === null && layout.areas.length > 1;

    // A multi-tree harvest's total is split evenly across its (still existing)
    // trees, then summed per orchard area and species. In a scoped view only
    // the scoped trees' shares are counted.
    const areaTotals = layout.areas.map(() => ({}));
    for (const r of harvestsThisYear) {
      const found = (r.treeIds || []).map((id) => treeMap.get(id)).filter(Boolean);
      if (!found.length) continue;
      const share = (Number(r.quantityKg) || 0) / found.length;
      for (const tree of found) {
        if (scope !== null && !scopedIds.has(tree.id)) continue;
        const totals = areaTotals[areaOf(tree)] || areaTotals[0];
        totals[tree.species] = (totals[tree.species] || 0) + share;
      }
    }

    const blocks = [];
    areaTotals.forEach((totals, i) => {
      const speciesRows = SPECIES.filter((s) => totals[s]);
      if (!speciesRows.length) return;
      const subtotal = speciesRows.reduce((sum, s) => sum + totals[s], 0);
      blocks.push(el('div', { style: blocks.length ? 'margin-top:14px' : null },
        multiArea ? el('div', { class: 'row-between', style: 'margin-bottom:4px' },
          el('strong', {}, areaName(i)),
          el('span', { class: 'muted' }, fmtKg(subtotal)),
        ) : null,
        el('table', { class: 'yield-table' },
          el('tbody', {},
            speciesRows.map((s) => el('tr', {},
              el('td', {}, speciesDot(s), ' ', t(`species.${s}`)),
              el('td', { class: 'num' }, fmtKg(totals[s])),
            )),
          ),
        ),
      ));
    });

    if (blocks.length) {
      container.append(el('div', { class: 'card' }, blocks));
    } else {
      container.append(el('p', { class: 'hint' }, t('dash.no_yield', { year })));
    }
  }

  // ----- 6. Recent activity -----
  container.append(el('h2', { class: 'section-title' }, t('dash.recent')));
  const recent = [...records]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) // stable: ties keep insertion order
    .slice(0, 10);

  if (!recent.length) {
    container.append(el('p', { class: 'hint' }, t('dash.no_activity')));
    return;
  }

  container.append(el('div', { class: 'list' },
    recent.map((r) => {
      const treeIds = r.treeIds || [];
      const onlyTree = treeIds.length === 1 ? treeMap.get(treeIds[0]) : null;
      return el('a', { class: 'list-item', href: `#/record/${r.id}/edit` },
        el('span', { class: 'tl-icon', 'aria-hidden': 'true' }, RECORD_ICONS[r.type]),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' },
            [t(`type.${r.type}`), recordSummary(r)].filter(Boolean).join(' · ')),
          el('div', { class: 'li-sub' },
            onlyTree ? onlyTree.label : t('rec.trees_count', { n: treeIds.length })),
        ),
        el('div', { class: 'li-side' }, formatDate(r.date)),
      );
    }),
  ));
}
