// Shared constants: species, record types, colors, enums.
// Species colors come from a CVD-validated categorical palette; on the map they
// are always paired with a letter + legend (never color alone).

export const APP_VERSION = '1.0.0';

export const SPECIES = ['apple', 'pear', 'plum', 'cherry', 'peach', 'fig', 'apricot', 'nectarine'];

export const SPECIES_COLORS = {
  apple: '#e34948',
  pear: '#008300',
  plum: '#2a78d6', // blue — "plava šljiva"
  cherry: '#4a3aa7',
  peach: '#eb6834',
  fig: '#1baf7a',
  apricot: '#eda100',
  nectarine: '#e87ba4',
};

// One/two-letter codes shown inside map circles (unique per language).
export const SPECIES_SHORT = {
  en: { apple: 'A', pear: 'Pr', plum: 'Pl', cherry: 'C', peach: 'Pe', fig: 'F', apricot: 'Ap', nectarine: 'N' },
  hr: { apple: 'J', pear: 'K', plum: 'Š', cherry: 'T', peach: 'B', fig: 'S', apricot: 'M', nectarine: 'N' },
};

export const RECORD_TYPES = ['harvest', 'spray', 'fertilize', 'prune', 'care', 'observation'];

export const RECORD_ICONS = {
  harvest: '🧺',
  spray: '💦',
  fertilize: '🌾',
  prune: '✂️',
  care: '🧤',
  observation: '🔍',
};

export const CARE_SUBTYPES = ['watering', 'mulching', 'tying', 'weeding', 'thinning', 'other'];

export const PRUNE_KINDS = ['winter', 'summer', 'formative', 'other'];

export const SEVERITIES = ['low', 'medium', 'high'];

export const STATUSES = ['alive', 'removed', 'dead'];

// Default orchard layout used until the user configures rows in Settings.
export const DEFAULT_LAYOUT = {
  rows: [
    { number: 1, positions: 10 },
    { number: 2, positions: 10 },
    { number: 3, positions: 10 },
    { number: 4, positions: 10 },
    { number: 5, positions: 10 },
    { number: 6, positions: 10 },
    { number: 7, positions: 10 },
  ],
};

// Layout v2 adds orchard areas: { areas: [{name}], rows: [{number, positions, area}] }
// where `area` is an index into `areas`. This normalizer accepts both the old
// { rows } shape (from existing settings/backups) and the new one, so no
// stored data ever needs migrating.
export function normalizeLayout(layout) {
  const src = (layout && Array.isArray(layout.rows) && layout.rows.length) ? layout : DEFAULT_LAYOUT;
  const areas = (Array.isArray(src.areas) && src.areas.length)
    ? src.areas.map((a) => ({ name: String(a.name || '') }))
    : [{ name: '' }];
  const rows = src.rows.map((r) => ({
    number: Number(r.number),
    positions: Number(r.positions) || 10,
    area: Math.min(Math.max(0, Number(r.area) || 0), areas.length - 1),
  }));
  return { areas, rows };
}
