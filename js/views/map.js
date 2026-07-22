// Orchard map: SVG grid of rows/positions, one colored circle per tree.
// Colors are never the only signal — each circle carries a species letter,
// and the legend below repeats color + name + count.

import { getAll, getSetting } from '../db.js';
import { t, getLang } from '../i18n.js';
import { el, emptyState, navigate, speciesDot } from '../ui.js';
import { SPECIES, SPECIES_COLORS, SPECIES_SHORT, normalizeLayout } from '../constants.js';
import { getScope, clampScope, filterTreesByScope } from '../scope.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const CELL = 46;      // horizontal step per position
const R = 17;         // tree circle radius
const GUTTER = 64;    // left gutter for row labels
const TOP = 16;       // top padding
const ROW_H = CELL + 14;
const PAD_RIGHT = 16;

// el()-style builder for SVG namespace elements.
function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of children) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (kid instanceof Node) node.appendChild(kid);
    else node.appendChild(document.createTextNode(String(kid)));
  }
  return node;
}

// Union of configured layout rows and rows actually used by trees (so a tree
// planted outside the configured layout is still visible), grouped by orchard
// area. Rows unknown to the layout land in the first area.
function effectiveAreas(layout, trees) {
  const rowMap = new Map(); // row number -> { positions, area }
  for (const row of layout.rows) {
    const n = Number(row.number);
    if (!Number.isFinite(n)) continue;
    const prev = rowMap.get(n);
    rowMap.set(n, {
      positions: Math.max(prev ? prev.positions : 0, Number(row.positions) || 0),
      area: prev ? prev.area : row.area,
    });
  }
  for (const tree of trees) {
    const n = Number(tree.row);
    if (!Number.isFinite(n) || n <= 0) continue;
    const pos = Number(tree.position);
    const prev = rowMap.get(n);
    rowMap.set(n, {
      positions: Math.max(prev ? prev.positions : 0, Number.isFinite(pos) ? pos : 0),
      area: prev ? prev.area : 0,
    });
  }

  const areas = layout.areas.map((a, i) => ({
    name: a.name || t('map.area_fallback', { n: i + 1 }),
    rows: [],
  }));
  for (const [number, info] of [...rowMap.entries()].sort((a, b) => a[0] - b[0])) {
    (areas[info.area] || areas[0]).rows.push({ number, positions: info.positions });
  }
  // Keep empty areas: a freshly added orchard must stay visible on the map so
  // the user sees it exists and gets pointed at Settings to add rows.
  return areas;
}

function buildSvg(rows, trees) {
  // First tree per slot wins, but a living tree replaces a removed/dead one.
  const occupied = new Map(); // "row:position" -> tree
  for (const tree of trees) {
    const rn = Number(tree.row);
    const pos = Number(tree.position);
    if (!Number.isFinite(rn) || !Number.isFinite(pos) || pos <= 0) continue;
    const key = `${rn}:${pos}`;
    const existing = occupied.get(key);
    if (!existing || (existing.status !== 'alive' && tree.status === 'alive')) {
      occupied.set(key, tree);
    }
  }

  const maxPositions = rows.reduce((m, r) => Math.max(m, r.positions), 0);
  const width = Math.max(320, GUTTER + maxPositions * CELL + PAD_RIGHT);
  const height = TOP + rows.length * ROW_H;
  const short = SPECIES_SHORT[getLang()] || SPECIES_SHORT.en;

  const svg = svgEl('svg', { class: 'map-svg', width, height, xmlns: SVG_NS });

  rows.forEach((row, i) => {
    const cy = TOP + i * ROW_H + ROW_H / 2;
    svg.appendChild(svgEl('text', {
      x: 8, y: cy, fill: '#52514e', 'font-size': 13, 'dominant-baseline': 'central',
    }, t('map.row', { n: row.number })));

    for (let pos = 1; pos <= row.positions; pos++) {
      const cx = GUTTER + (pos - 1) * CELL + CELL / 2;
      const tree = occupied.get(`${row.number}:${pos}`);
      if (tree) {
        svg.appendChild(svgEl('g', {
          class: 'tree-mark',
          opacity: tree.status !== 'alive' ? 0.35 : null,
          onclick: () => navigate(`#/tree/${tree.id}`),
        },
          svgEl('title', {}, `${tree.label} — ${t(`species.${tree.species}`)}`),
          svgEl('circle', { cx, cy, r: R, fill: SPECIES_COLORS[tree.species] || '#999' }),
          svgEl('text', {
            x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'central',
            fill: '#fff', 'font-size': 12, 'font-weight': 700,
          }, short[tree.species] || ''),
        ));
      } else {
        svg.appendChild(svgEl('circle', {
          cx, cy, r: 6, fill: 'none', stroke: '#d5d8d0', 'stroke-width': 1.5,
        }));
      }
    }
  });

  return svg;
}

export async function render(container) {
  const layout = normalizeLayout(await getSetting('layout'));
  const trees = await getAll('trees');

  if (!trees.length) {
    container.append(
      el('h1', { class: 'page-title' }, t('map.title')),
      emptyState('🗺️', t('map.empty'), t('tree.add_first'), () => navigate('#/tree/new?bulk=1')),
    );
    return;
  }

  const scope = clampScope(getScope(), layout);
  const scopedTrees = filterTreesByScope(trees, layout, scope);
  const counts = {};
  for (const tree of scopedTrees) counts[tree.species] = (counts[tree.species] || 0) + 1;

  container.append(
    el('div', { class: 'page-head' },
      el('h1', { class: 'page-title' }, t('map.title')),
    ),
    el('p', { class: 'hint' }, t('map.hint')),
  );

  let areaGroups = effectiveAreas(layout, trees);
  if (scope !== null) areaGroups = areaGroups.filter((_, i) => i === scope);
  for (const area of areaGroups) {
    if (areaGroups.length > 1) {
      container.append(el('h2', { class: 'section-title' }, area.name));
    }
    if (area.rows.length) {
      container.append(el('div', { class: 'map-wrap' }, buildSvg(area.rows, trees)));
    } else {
      container.append(el('div', { class: 'card' },
        el('p', { class: 'hint', style: 'margin:0' }, t('map.area_empty')),
      ));
    }
  }

  container.append(
    el('div', { class: 'card' },
      el('div', { class: 'section-title' }, t('map.legend')),
      el('div', { class: 'legend' },
        SPECIES.filter((s) => counts[s]).map((s) => el('span', { class: 'legend-item' },
          speciesDot(s),
          `${t(`species.${s}`)} (${counts[s]})`,
        )),
      ),
    ),
  );
}
