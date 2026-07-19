// Shared DOM helpers: element builder, toasts, dialogs, small formatters.

import { SPECIES_COLORS } from './constants.js';
import { t, getLang } from './i18n.js';

// el('div', { class: 'card', onclick: fn }, child1, 'text', [more, kids])
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2), v);
    } else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
    } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required' || k === 'multiple' || k === 'open') {
      node[k] = Boolean(v);
    } else if (k === 'value') {
      node.value = v;
    } else {
      node.setAttribute(k, v);
    }
  }
  appendKids(node, children);
  return node;
}

function appendKids(node, kids) {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) appendKids(node, kid);
    else if (kid instanceof Node) node.appendChild(kid);
    else node.appendChild(document.createTextNode(String(kid)));
  }
}

export function navigate(hash) {
  location.hash = hash;
}

// True when this element is the top-most layered surface (modal/sheet/lightbox),
// so Esc only closes one layer at a time.
export function isTopLayer(node) {
  const layers = document.querySelectorAll('.overlay, .lightbox');
  return layers.length > 0 && layers[layers.length - 1] === node;
}

let toastTimer = null;
export function toast(msg, kind = 'ok') {
  let host = document.getElementById('toast');
  if (!host) {
    host = el('div', { id: 'toast', class: 'toast', role: 'status' });
    document.body.appendChild(host);
  }
  host.textContent = msg;
  host.className = `toast toast-${kind} toast-show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => host.classList.remove('toast-show'), 2600);
}

// Generic modal. Returns { overlay, close }. Closes on backdrop tap / Esc / ✕.
export function modal(title, contentNode, { onClose } = {}) {
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape' && isTopLayer(overlay)) close(); };
  const overlay = el('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } },
    el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'modal-head' },
        el('h2', { class: 'modal-title' }, title),
        el('button', { class: 'btn-icon', 'aria-label': t('common.close'), onclick: close }, '✕'),
      ),
      el('div', { class: 'modal-body' }, contentNode),
    ),
  );
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  return { overlay, close };
}

// Confirm dialog -> Promise<boolean>. Pass danger: true for red confirm button.
export function confirmDialog(message, { danger = false, confirmLabel } = {}) {
  return new Promise((resolve) => {
    const body = el('div', {},
      el('p', { class: 'confirm-msg' }, message),
      el('div', { class: 'btn-row' },
        // resolve BEFORE close: close() fires onClose -> resolve(false), and a
        // promise settles on its first resolve, so the order here is load-bearing.
        el('button', { class: 'btn btn-ghost', onclick: () => { resolve(false); m.close(); } }, t('common.cancel')),
        el('button', {
          class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
          onclick: () => { resolve(true); m.close(); },
        }, confirmLabel || t('common.confirm')),
      ),
    );
    const m = modal(t('common.confirm_title'), body, { onClose: () => resolve(false) });
  });
}

// Bottom action sheet with a list of choices: [{ icon, label, onPick }]
export function sheet(title, items) {
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && isTopLayer(overlay)) close(); };
  const overlay = el('div', { class: 'overlay overlay-bottom', onclick: (e) => { if (e.target === overlay) close(); } },
    el('div', { class: 'sheet' },
      el('div', { class: 'sheet-title' }, title),
      items.map((it) => el('button', {
        class: 'sheet-item',
        onclick: () => { close(); it.onPick(); },
      }, el('span', { class: 'sheet-icon' }, it.icon || ''), it.label)),
    ),
  );
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  return { close };
}

export function emptyState(icon, text, actionLabel, onAction) {
  return el('div', { class: 'empty' },
    el('div', { class: 'empty-icon' }, icon),
    el('p', { class: 'empty-text' }, text),
    actionLabel ? el('button', { class: 'btn btn-primary', onclick: onAction }, actionLabel) : null,
  );
}

export function speciesDot(species) {
  return el('span', {
    class: 'dot',
    style: `background:${SPECIES_COLORS[species] || '#999'}`,
    'aria-hidden': 'true',
  });
}

// Kilograms with locale decimal separator ("2,5 kg" in HR).
export function fmtKg(n) {
  const num = Number(n) || 0;
  return `${num.toLocaleString(getLang() === 'hr' ? 'hr-HR' : 'en-GB', { maximumFractionDigits: 2 })} kg`;
}

export function todayISO() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// date math on "YYYY-MM-DD" strings (day granularity, timezone-proof)
export function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days)));
  const p = (x) => String(x).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}
