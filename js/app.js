// App entry: boot, hash router, tab bar, service worker registration.

import { openDb, getSetting, setSetting } from './db.js';
import { t, getLang } from './i18n.js';
import { el, sheet, navigate } from './ui.js';
import { revokeAll } from './photos.js';
import { RECORD_TYPES, RECORD_ICONS, DEFAULT_LAYOUT, normalizeLayout } from './constants.js';
import { getScope, setScope, clampScope } from './scope.js';

import * as dashboard from './views/dashboard.js';
import * as trees from './views/trees.js';
import * as treeForm from './views/tree-form.js';
import * as treeDetail from './views/tree-detail.js';
import * as recordForm from './views/record-form.js';
import * as map from './views/map.js';
import * as settings from './views/settings.js';

// [segments pattern, view]; ':x' captures into params
const ROUTES = [
  [[], dashboard],
  [['trees'], trees],
  [['tree', 'new'], treeForm],
  [['tree', ':id'], treeDetail],
  [['tree', ':id', 'edit'], treeForm],
  [['record', 'new'], recordForm],
  [['record', ':id', 'edit'], recordForm],
  [['map'], map],
  [['settings'], settings],
];

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathStr, queryStr] = raw.split('?');
  const segs = pathStr ? pathStr.split('/').filter(Boolean) : [];
  return { segs, query: new URLSearchParams(queryStr || '') };
}

function matchRoute(segs) {
  for (const [pattern, view] of ROUTES) {
    if (pattern.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < pattern.length; i++) {
      if (pattern[i].startsWith(':')) params[pattern[i].slice(1)] = decodeURIComponent(segs[i]);
      else if (pattern[i] !== segs[i]) { ok = false; break; }
    }
    if (ok) return { view, params };
  }
  return { view: dashboard, params: {} };
}

// Renders are serialized: two rapid hash changes would otherwise interleave
// their async renders and append both views into the container.
let routeChain = Promise.resolve();

function route() {
  routeChain = routeChain.then(doRoute);
  return routeChain;
}

// Orchard tabs in the header. Hidden for single-orchard layouts; refreshed on
// every route so renames/additions from Settings show up immediately.
async function renderScopeBar() {
  const host = document.getElementById('scopebar');
  const layout = normalizeLayout(await getSetting('layout'));
  if (layout.areas.length <= 1) {
    host.innerHTML = '';
    host.style.display = 'none';
    return;
  }
  const scope = clampScope(getScope(), layout);
  host.innerHTML = '';
  host.style.display = '';
  const btn = (label, val) => el('button', {
    class: `scope-btn${scope === val ? ' scope-on' : ''}`,
    onclick: () => { if (scope !== val) setScope(val); },
  }, label);
  host.append(
    btn(t('scope.all'), null),
    ...layout.areas.map((a, i) => btn(a.name || t('map.area_fallback', { n: i + 1 }), i)),
  );
}

async function doRoute() {
  const { segs, query } = parseHash();
  const { view, params } = matchRoute(segs);
  revokeAll(); // release photo object URLs from the previous view
  await renderScopeBar();
  const container = document.getElementById('view');
  container.innerHTML = '';
  container.scrollTop = 0;
  window.scrollTo(0, 0);
  setActiveTab(segs[0] || '');
  try {
    await view.render(container, { ...params, query });
  } catch (err) {
    console.error(err);
    container.appendChild(el('div', { class: 'card' }, t('common.error')));
  }
}

const TABS = [
  { key: '', hash: '#/', label: 'nav.dashboard', icon: '🏠' },
  { key: 'trees', hash: '#/trees', label: 'nav.trees', icon: '🌳' },
  { key: '+', hash: null, label: 'nav.add', icon: '+' },
  { key: 'map', hash: '#/map', label: 'nav.map', icon: '🗺️' },
  { key: 'settings', hash: '#/settings', label: 'nav.settings', icon: '⚙️' },
];

function quickAddSheet() {
  const items = RECORD_TYPES.map((type) => ({
    icon: RECORD_ICONS[type],
    label: t(`type.${type}`),
    onPick: () => navigate(`#/record/new?type=${type}`),
  }));
  items.push({ icon: '🌱', label: t('tree.add_single'), onPick: () => navigate('#/tree/new') });
  items.push({ icon: '🌱', label: t('tree.bulk_add'), onPick: () => navigate('#/tree/new?bulk=1') });
  sheet(t('dash.quick_add'), items);
}

function renderNav() {
  const nav = document.getElementById('tabbar');
  nav.setAttribute('aria-label', t('nav.main'));
  nav.innerHTML = '';
  for (const tab of TABS) {
    if (tab.key === '+') {
      nav.appendChild(el('button', {
        class: 'tab tab-add', 'aria-label': t('nav.add'), onclick: quickAddSheet,
      }, el('span', { class: 'tab-add-circle' }, '+')));
    } else {
      nav.appendChild(el('a', { class: 'tab', href: tab.hash, dataset: { tab: tab.key } },
        el('span', { class: 'tab-icon', 'aria-hidden': 'true' }, tab.icon),
        el('span', { class: 'tab-label' }, t(tab.label)),
      ));
    }
  }
  setActiveTab(parseHash().segs[0] || '');
}

function setActiveTab(seg) {
  // tree pages belong to the Trees tab
  const key = seg === 'tree' ? 'trees' : seg === 'record' ? '' : seg;
  document.querySelectorAll('#tabbar .tab[data-tab]').forEach((a) => {
    a.classList.toggle('tab-on', a.dataset.tab === key);
  });
}

async function boot() {
  document.documentElement.lang = getLang();
  await openDb();
  if (!(await getSetting('layout'))) await setSetting('layout', DEFAULT_LAYOUT);
  if (!(await getSetting('schemaVersion'))) await setSetting('schemaVersion', 1);
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
  renderNav();
  await route();
  window.addEventListener('hashchange', route);
  window.addEventListener('orchard:langchange', () => { renderNav(); route(); });
  window.addEventListener('orchard:scopechange', route);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot();
