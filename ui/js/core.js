// Lógica pura del widget: catálogos de diseño, ajustes, modelo de vista,
// formatos de tiempo, umbrales y avisos. Sin DOM ni Tauri, se prueba con node --test.

/* ------------------------------------------------------------ catálogos */
export const PALETTES = {
  marca: { claude: '#D97757', gemini: '#4C8DF6', pool: '#A78BFA' },
  pastel: { claude: '#F4A988', gemini: '#8EC5FF', pool: '#C9B6FF' },
  neon: { claude: '#FF7A45', gemini: '#22D3EE', pool: '#E879F9' },
  natural: { claude: '#E0915C', gemini: '#5FB49C', pool: '#8C9EDB' },
  mono: { claude: '#E5E7EB', gemini: '#E5E7EB', pool: '#E5E7EB' },
};

export const THEMES = {
  oscuro: { bg: [24, 24, 30], text: '#f2f2f5', muted: '#9a9aa8', cell: 'rgba(255,255,255,.05)', border: 'rgba(255,255,255,.08)', trackBase: '255,255,255', btnHover: 'rgba(255,255,255,.08)' },
  medianoche: { bg: [14, 18, 36], text: '#eef1ff', muted: '#8f98bd', cell: 'rgba(140,160,255,.07)', border: 'rgba(140,160,255,.14)', trackBase: '170,185,255', btnHover: 'rgba(140,160,255,.12)' },
  grafito: { bg: [32, 32, 32], text: '#ffffff', muted: '#a0a0a0', cell: 'rgba(255,255,255,.04)', border: 'rgba(255,255,255,.06)', trackBase: '255,255,255', btnHover: 'rgba(255,255,255,.08)' },
  claro: { bg: [249, 249, 251], text: '#1b1b22', muted: '#6b6b78', cell: 'rgba(0,0,0,.04)', border: 'rgba(0,0,0,.08)', trackBase: '0,0,0', btnHover: 'rgba(0,0,0,.06)' },
};

export const WALLPAPERS = {
  azul: 'radial-gradient(circle at 20% 20%,#3b4a7a 0,#1b2238 45%,#0e1220 100%)',
  bloom: 'radial-gradient(circle at 70% 60%,#3a7bd5 0,#2a4fa0 25%,transparent 55%),radial-gradient(circle at 30% 30%,#7f5af0 0,transparent 45%),#0b1130',
  atardecer: 'linear-gradient(135deg,#ff9a6b 0%,#c86dd7 45%,#3a3897 100%)',
  claro: 'linear-gradient(160deg,#dfe7f3 0%,#f4efe9 100%)',
  negro: '#0b0b0d',
};

export const FONTS = {
  segoe: "'Segoe UI Variable','Segoe UI',system-ui,sans-serif",
  inter: "Inter,'Segoe UI Variable','Segoe UI',system-ui,sans-serif",
  redondeada: "'Nunito','Varela Round','Segoe UI Variable','Segoe UI',system-ui,sans-serif",
  mono: "'Cascadia Code','JetBrains Mono',Consolas,monospace",
};

export const SPARK = (cx, cy, r) => {
  const k = r * 0.18;
  return `M${cx} ${cy - r} Q${cx + k} ${cy - k} ${cx + r} ${cy} Q${cx + k} ${cy + k} ${cx} ${cy + r} Q${cx - k} ${cy + k} ${cx - r} ${cy} Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
};

/* Iconos A–H del diseño. `fg` es el color de primer plano y `track` el del fondo
   del anillo, para que el icono se lea igual en tema claro y oscuro. */
export const ICONS = {
  A: { name: 'Anillo + chispa', svg: (c, fg, track) => `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${track}" stroke-width="2.5"/><circle cx="12" cy="12" r="9.5" fill="none" stroke="${c.claude}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="44.8 59.7" transform="rotate(-90 12 12)"/><path d="${SPARK(12, 12, 4.6)}" fill="${fg}"/>` },
  B: { name: 'Velocímetro', svg: (c, fg, track) => `<path d="M4.2 17.5a9 9 0 1 1 15.6 0" fill="none" stroke="${track}" stroke-width="2.5" stroke-linecap="round"/><path d="M4.2 17.5a9 9 0 0 1 11.3-13.3" fill="none" stroke="${c.gemini}" stroke-width="2.5" stroke-linecap="round"/><path d="M12 13.5 16.2 8.8" stroke="${fg}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.8" fill="${fg}"/>` },
  C: { name: 'Donut segmentado', svg: c => `<g fill="none" stroke-width="3.2" stroke-linecap="round" transform="rotate(-90 12 12)"><circle cx="12" cy="12" r="8.5" stroke="${c.claude}" stroke-dasharray="13.8 39.6" stroke-dashoffset="-1.5"/><circle cx="12" cy="12" r="8.5" stroke="${c.gemini}" stroke-dasharray="13.8 39.6" stroke-dashoffset="-19.3"/><circle cx="12" cy="12" r="8.5" stroke="${c.pool}" stroke-dasharray="13.8 39.6" stroke-dashoffset="-37.1"/></g>` },
  D: { name: 'Barras de nivel', svg: c => `<rect x="4" y="9" width="4" height="11" rx="2" fill="${c.claude}"/><rect x="10" y="4" width="4" height="16" rx="2" fill="${c.gemini}"/><rect x="16" y="12" width="4" height="8" rx="2" fill="${c.pool}"/>` },
  E: { name: 'Batería IA', svg: (c, fg) => `<rect x="2.5" y="6.5" width="17" height="11" rx="3" fill="none" stroke="${fg}" stroke-width="2"/><rect x="20.5" y="10" width="1.8" height="4" rx=".9" fill="${fg}"/><path d="${SPARK(11, 12, 3.6)}" fill="${c.claude}"/>` },
  F: { name: 'Reloj de arena', svg: (c, fg) => `<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" fill="none" stroke="${fg}" stroke-width="1.8" stroke-linecap="round"/><path d="M8.6 19.5c.8-2.6 3.4-3.4 3.4-5s0 2.4 3.4 5z" fill="${c.pool}"/><path d="M9.5 7h5c-.6 1.6-2.5 2.4-2.5 3.6C12 9.4 10.1 8.6 9.5 7z" fill="${c.pool}"/>` },
  G: { name: 'Pulso', svg: (c, fg, track) => `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${track}" stroke-width="2"/><path d="M4.5 12.5h3.3l1.8-4 3 8 2-5.5 1.3 1.5h3.6" fill="none" stroke="${c.gemini}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` },
  H: { name: 'Chispa en órbita', svg: (c, fg) => `<path d="M20.5 12a8.5 8.5 0 1 1-4.2-7.3" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round"/><circle cx="18.6" cy="6.6" r="1.8" fill="${c.claude}"/><path d="${SPARK(12, 12, 4.8)}" fill="${fg}"/>` },
};

/* Opciones con valores cerrados: etiquetas para Ajustes y validación de lo guardado. */
export const CHOICES = {
  theme: { oscuro: 'Oscuro', medianoche: 'Medianoche', grafito: 'Grafito', claro: 'Claro' },
  wallpaper: { azul: 'Azul', bloom: 'Bloom', atardecer: 'Atardecer', claro: 'Claro', negro: 'Negro' },
  palette: { marca: 'Marca', pastel: 'Pastel', neon: 'Neón', natural: 'Natural', mono: 'Mono', custom: 'Personalizada' },
  layout: { grid2: 'Cuadrícula 2', mosaic3: 'Mosaico 3', rows: 'Filas' },
  cellStyle: { relleno: 'Relleno', borde: 'Borde', ninguno: 'Ninguno' },
  cellOrient: { vertical: 'Vertical', horizontal: 'Horizontal' },
  arc: { 360: 'Círculo completo', 270: 'Arco 270°' },
  cap: { round: 'Redondeados', butt: 'Rectos' },
  dir: { horario: 'Horario', antihorario: 'Antihorario' },
  center: { pct: 'Porcentaje', pctlabel: '% + etiqueta', none: 'Nada' },
  pctWeight: { 300: 'Fino', 400: 'Normal', 600: 'Semi', 700: 'Negrita' },
  compactWeight: { 300: 'Fino', 400: 'Normal', 600: 'Semi', 700: 'Negrita' },
  reset: { rel: 'Relativo', abs: 'Fecha/hora', both: 'Ambos', none: 'Oculto' },
  font: { segoe: 'Segoe UI', inter: 'Inter', redondeada: 'Redondeada', mono: 'Mono' },
  icon: Object.fromEntries(Object.entries(ICONS).map(([id, i]) => [id, i.name])),
};

/* Rangos de los deslizadores (también se usan para validar). */
export const RANGES = {
  opacity: [30, 100, '%'], radius: [0, 28, 'px'], width: [280, 440, 'px'],
  warn: [10, 60, '%'], crit: [1, 30, '%'], gap: [2, 16, 'px'],
  ringSize: [40, 96, 'px'], ringStroke: [2, 14, 'px'], trackOp: [0, 30, '%'],
  pctScale: [14, 34, '%'], titleSize: [12, 18, 'px'], labelSize: [11, 15, 'px'],
  compactSize: [26, 52, 'px'], compactFont: [7, 14, 'px'], trayRingSize: [22, 44, 'px'],
};

export const DEFAULTS = {
  icon: 'A', theme: 'oscuro', wallpaper: 'azul', opacity: 84, blur: true, radius: 16, width: 340, shadow: true,
  palette: 'marca', colors: { ...PALETTES.marca },
  layout: 'grid2', cellStyle: 'relleno', cellOrient: 'vertical', gap: 8,
  ringSize: 64, ringStroke: 6, cap: 'round', arc: 360, dir: 'horario', trackOp: 9, glow: false,
  center: 'pct', pctWeight: 600, pctScale: 24, pctSymbol: true,
  thresholds: true, warn: 30, crit: 10, warnColor: '#F59E0B', critColor: '#EF4444',
  reset: 'rel', clockIcon: true,
  title: 'AI Usage', showLogo: true, showUpdated: true, showButtons: true, groupHeaders: true,
  font: 'segoe', titleSize: 14, labelSize: 12, monoNums: false,
  compactSize: 36, compactFont: 9, compactWeight: 400, compactLabels: true, compactSeparators: true,
  trayBadge: true, trayRingSize: 30,
  compact: false, pinned: false, notifications: true, wslDistro: '',
};

const HEX = /^#[0-9a-f]{6}$/i;
const NUMERIC_CHOICES = new Set(['arc', 'pctWeight', 'compactWeight']);

function validValue(key, value) {
  const def = DEFAULTS[key];
  if (key === 'blur' && typeof value === 'number') return value > 0; // JSON del configurador
  if (CHOICES[key]) {
    const v = NUMERIC_CHOICES.has(key) ? Number(value) : value;
    return String(v) in CHOICES[key] ? v : def;
  }
  if (RANGES[key]) {
    const [min, max] = RANGES[key];
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : def;
  }
  if (key.endsWith('Color')) return HEX.test(value) ? value : def;
  return typeof value === typeof def ? value : def;
}

/** Ajustes guardados (posiblemente parciales o antiguos) -> ajustes completos y válidos. */
export function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const S = {};
  for (const key of Object.keys(DEFAULTS)) {
    S[key] = key in src ? validValue(key, src[key]) : structuredClone(DEFAULTS[key]);
  }
  const colors = src.colors && typeof src.colors === 'object' ? src.colors : {};
  S.colors = Object.fromEntries(Object.entries(DEFAULTS.colors)
    .map(([k, def]) => [k, HEX.test(colors[k]) ? colors[k] : def]));
  return S;
}

/* ------------------------------------------------------------ modelo de vista */
const WINDOW_LABEL = { '5h': '5 h', weekly: 'Semanal' };
const WINDOW_MINI = { '5h': '5 h', weekly: 'Sem.' };
const SHORT_NAME = { pool: 'Cl & GPT' };

/**
 * Snapshot normalizado -> secciones para pintar. Cada grupo es una sección;
 * un proveedor con error y sin datos da una sección vacía con el mensaje.
 */
export function buildView(snapshot) {
  if (!snapshot) return [];
  return snapshot.providers.flatMap(p => {
    const colorKey = gid => (gid in DEFAULTS.colors ? gid : p.id in DEFAULTS.colors ? p.id : 'pool');
    if (!p.groups.length) {
      return [{ key: p.id, g: p.name, sub: null, colorKey: colorKey(p.id), error: p.error, stale: false, items: [] }];
    }
    return p.groups.map(gr => ({
      key: gr.id,
      g: p.name,
      sub: gr.name ?? null,
      colorKey: colorKey(gr.id),
      error: p.error ?? null,
      stale: Boolean(p.stale),
      items: gr.buckets.map(b => ({
        key: b.id,
        label: !gr.name && b.window === '5h' ? 'Sesión 5 h' : (WINDOW_LABEL[b.window] ?? b.window),
        mini: WINDOW_MINI[b.window] ?? b.window,
        short: gr.name ? (SHORT_NAME[gr.id] ?? gr.name) : p.name,
        pct: b.remaining,
        resetsAt: b.resets_at ? new Date(b.resets_at) : null,
      })),
    }));
  });
}

/* ------------------------------------------------------------ tiempo */
const MIN = 60_000;
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const pad = n => String(n).padStart(2, '0');
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function fmtRel(date, now = new Date()) {
  if (!date || Number.isNaN(date.getTime())) return '';
  const mins = Math.floor((date - now) / MIN);
  if (mins <= 0) return 'ahora';
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  if (d) return `en ${d} d ${h} h`;
  if (h) return `en ${h} h ${m} min`;
  return `en ${m} min`;
}

export function fmtAbs(date, now = new Date()) {
  if (!date || Number.isNaN(date.getTime())) return '';
  const days = Math.round((dayStart(date) - dayStart(now)) / 86_400_000);
  if (days === 0) return `hoy ${hhmm(date)}`;
  if (days === 1) return `mañana ${hhmm(date)}`;
  return `${DOW[date.getDay()]} ${date.getDate()}, ${hhmm(date)}`;
}

export function fmtAgo(iso, now = new Date()) {
  if (!iso) return '';
  const mins = Math.floor((now - new Date(iso)) / MIN);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `hace ${mins} min`;
  return `hace ${Math.floor(mins / 60)} h`;
}

/* ------------------------------------------------------------ umbrales y avisos */
export function colorFor(pct, base, S) {
  if (!S.thresholds) return base;
  return pct < S.crit ? S.critColor : pct < S.warn ? S.warnColor : base;
}

const allItems = view => view.flatMap(s => s.items.map(i => ({ section: s, item: i })));

export function hasCritical(view, S) {
  return allItems(view).some(({ item }) => item.pct < S.crit);
}

/**
 * Avisos por cuotas por debajo del umbral crítico. `notified` son las claves ya
 * avisadas; una clave sale de la lista cuando su cuota se recupera.
 */
export function nextAlerts(view, S, notified) {
  const critical = allItems(view).filter(({ item }) => item.pct < S.crit);
  const keys = critical.map(({ item }) => item.key);
  if (!S.notifications) return { alerts: [], notified: keys };
  const alerts = critical
    .filter(({ item }) => !notified.includes(item.key))
    .map(({ section, item }) => ({
      key: item.key,
      title: `${section.sub ?? section.g}: cuota casi agotada`,
      body: `${item.label}: queda ${Math.round(item.pct)} %. ${item.resetsAt ? `Se reinicia ${fmtRel(item.resetsAt)} (${fmtAbs(item.resetsAt)}).` : ''}`.trim(),
    }));
  return { alerts, notified: keys };
}

export function trayTooltip(view) {
  return view
    .filter(s => s.items.length)
    .map(s => `${s.items[0].short} ${s.items.map(i => `${i.mini} ${Math.round(i.pct)} %`).join(' · ')}`)
    .join('\n')
    .slice(0, 127);
}
