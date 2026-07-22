// Orchard scope: which orchard the whole app is currently looking at.
// null = all orchards. A device-local UI preference (localStorage), like language.

const LS_KEY = 'orchard.scope';

export function getScope() {
  const v = localStorage.getItem(LS_KEY);
  if (v === null || v === 'all') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function setScope(scope) {
  localStorage.setItem(LS_KEY, scope === null ? 'all' : String(scope));
  window.dispatchEvent(new CustomEvent('orchard:scopechange'));
}

// A stored scope may outlive the orchard it pointed at (area removed) or the
// multi-orchard setup itself — fall back to "all" in those cases.
export function clampScope(scope, layout) {
  return (scope !== null && layout.areas.length > 1 && scope < layout.areas.length) ? scope : null;
}

export function filterTreesByScope(trees, layout, scope) {
  if (scope === null || layout.areas.length <= 1) return trees;
  const rowToArea = new Map(layout.rows.map((r) => [r.number, r.area]));
  return trees.filter((tree) => (rowToArea.get(Number(tree.row)) ?? 0) === scope);
}
