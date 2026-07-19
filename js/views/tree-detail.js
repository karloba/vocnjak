// Tree detail: info card, karenca banner, quick actions, photos, timeline.

import { get, byIndex } from '../db.js';
import { t, formatDate } from '../i18n.js';
import {
  el, speciesDot, navigate, confirmDialog, toast, fmtKg, todayISO, addDaysISO, isTopLayer,
} from '../ui.js';
import { photosForTree, addPhoto, deletePhoto, photoURL } from '../photos.js';
import { RECORD_ICONS } from '../constants.js';

const QUICK_TYPES = ['harvest', 'spray', 'observation', 'care'];

function recordSummary(r) {
  switch (r.type) {
    case 'harvest': return fmtKg(r.quantityKg);
    case 'spray': return [r.product, r.dose].filter(Boolean).join(' · ');
    case 'fertilize': return [r.product, r.amount].filter(Boolean).join(' · ');
    case 'prune': return r.pruneKind ? t(`prune.${r.pruneKind}`) : '';
    case 'care': return r.subtype ? t(`care.${r.subtype}`) : '';
    case 'observation':
      return [r.pestOrDisease, r.severity ? t(`sev.${r.severity}`) : null].filter(Boolean).join(' · ');
    default: return '';
  }
}

function openLightbox(photo, onDeleted) {
  const close = () => {
    lb.remove();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
  };
  // Esc only closes the lightbox when no dialog (e.g. delete confirm) sits on top;
  // Back/forward navigation closes it so it can't outlive its revoked blob URL.
  const onKey = (e) => { if (e.key === 'Escape' && isTopLayer(lb)) close(); };
  window.addEventListener('hashchange', close);
  const lb = el('div', { class: 'lightbox', onclick: (e) => { if (e.target === lb) close(); } },
    el('img', { src: photoURL(photo), alt: photo.caption || '' }),
    photo.caption ? el('div', { class: 'lightbox-caption' }, photo.caption) : null,
    el('div', { class: 'lightbox-bar' },
      el('button', {
        class: 'btn-icon',
        'aria-label': t('common.delete'),
        onclick: async () => {
          const ok = await confirmDialog(t('photo.delete_confirm'), { danger: true });
          if (!ok) return;
          await deletePhoto(photo.id);
          close();
          toast(t('common.deleted'));
          onDeleted();
        },
      }, '🗑'),
      el('button', { class: 'btn-icon', 'aria-label': t('common.close'), onclick: close }, '✕'),
    ),
  );
  document.addEventListener('keydown', onKey);
  document.body.appendChild(lb);
}

export async function render(container, params) {
  const tree = await get('trees', params.id);
  if (!tree) {
    container.appendChild(el('div', { class: 'card' }, t('tree.not_found')));
    return;
  }

  const rerender = () => {
    container.innerHTML = '';
    render(container, params);
  };

  // ----- Page head -----
  container.appendChild(el('div', { class: 'page-head' },
    el('h1', { class: 'page-title' },
      tree.label,
      tree.status !== 'alive'
        ? [' ', el('span', { class: `badge badge-${tree.status}` }, t(`status.${tree.status}`))]
        : null,
    ),
    el('a', { class: 'btn btn-ghost btn-sm', href: `#/tree/${tree.id}/edit` }, t('common.edit')),
  ));

  // ----- Info card -----
  const currentYear = new Date().getFullYear();
  const infoLines = [];
  if (tree.plantedYear) {
    const age = Math.max(1, currentYear - tree.plantedYear + 1);
    infoLines.push(`${t('tree.age')}: ${t('tree.age_value', { n: age })} (${tree.plantedYear})`);
  }
  if (tree.rootstock) {
    infoLines.push(`${t('tree.rootstock')}: ${tree.rootstock}`);
  }
  if (tree.row != null && tree.position != null) {
    infoLines.push(`${t('tree.row')} ${tree.row} · ${t('tree.position')} ${tree.position}`);
  }
  container.appendChild(el('div', { class: 'card' },
    el('div', { class: 'row' },
      speciesDot(tree.species),
      el('span', { class: 'li-title' },
        t(`species.${tree.species}`) + (tree.variety ? ` · ${tree.variety}` : '')),
    ),
    infoLines.map((line) => el('div', { class: 'li-sub' }, line)),
    tree.notes ? el('p', { class: 'mb0' }, tree.notes) : null,
  ));

  // ----- Records (needed for karenca + timeline) -----
  const records = (await byIndex('records', 'treeIds', tree.id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // ----- Karenca banner: the LATEST safe date across all still-active PHIs
  // (overlapping sprays are routine; the longest interval is the binding one) -----
  const today = todayISO();
  let worstPhi = null;
  for (const r of records) {
    if (r.type !== 'spray' || r.phiDays === null || r.phiDays === undefined || r.phiDays === '') continue;
    const safe = addDaysISO(r.date, r.phiDays);
    if (safe >= today && (!worstPhi || safe > worstPhi.safe)) worstPhi = { safe, product: r.product };
  }
  if (worstPhi) {
    container.appendChild(el('div', { class: 'warn-card' },
      [t('rec.safe_from', { date: formatDate(worstPhi.safe) }), worstPhi.product].filter(Boolean).join(' · '),
    ));
  }

  // ----- Quick actions -----
  container.appendChild(el('div', { class: 'chips' },
    QUICK_TYPES.map((type) => el('button', {
      class: 'chip',
      onclick: () => navigate(`#/record/new?type=${type}&tree=${tree.id}`),
    }, RECORD_ICONS[type], t(`type.${type}`))),
  ));

  // ----- Photos -----
  const photos = (await photosForTree(tree.id))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    style: 'display:none',
    onchange: async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await addPhoto(file, { treeId: tree.id });
        toast(t('common.saved'));
        rerender();
      } catch (err) {
        console.error(err);
        toast(t('common.error'), 'err');
      }
    },
  });

  const addBtn = el('button', {
    class: 'btn btn-ghost btn-sm',
    onclick: () => fileInput.click(),
  }, `+ ${t('photo.add')}`);

  container.appendChild(el('h2', { class: 'section-title' }, t('tree.photos')));
  if (photos.length) {
    container.appendChild(el('div', { class: 'photo-grid' },
      photos.map((p) => el('img', {
        class: 'photo-thumb',
        src: photoURL(p),
        alt: p.caption || '',
        loading: 'lazy',
        onclick: () => openLightbox(p, rerender),
      })),
    ));
    container.appendChild(el('div', { class: 'mt' }, addBtn, fileInput));
  } else {
    container.appendChild(el('p', { class: 'hint' }, t('photo.none')));
    container.appendChild(el('div', { class: 'mt' }, addBtn, fileInput));
  }

  // ----- Timeline -----
  container.appendChild(el('h2', { class: 'section-title' }, t('tree.timeline')));
  if (!records.length) {
    container.appendChild(el('div', { class: 'card' },
      el('p', { class: 'hint' }, t('tree.no_records')),
    ));
    return;
  }
  container.appendChild(el('div', { class: 'card' },
    el('ul', { class: 'tl' },
      records.map((r) => {
        const subParts = [
          r.notes,
          r.treeIds && r.treeIds.length > 1 ? t('rec.trees_count', { n: r.treeIds.length }) : null,
        ].filter(Boolean);
        return el('li', {
          class: 'tl-item',
          style: 'cursor:pointer',
          onclick: () => navigate(`#/record/${r.id}/edit`),
        },
          el('div', { class: 'tl-icon', 'aria-hidden': 'true' }, RECORD_ICONS[r.type] || ''),
          el('div', { class: 'tl-body' },
            el('div', { class: 'tl-title' },
              [t(`type.${r.type}`), recordSummary(r)].filter(Boolean).join(' · ')),
            subParts.length ? el('div', { class: 'tl-sub' }, subParts.join(' · ')) : null,
          ),
          el('div', { class: 'tl-date' }, formatDate(r.date)),
        );
      }),
    ),
  ));
}
