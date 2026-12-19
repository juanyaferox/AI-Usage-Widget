// Ajustes sin DOM: secciones y controles del configurador, y el parche que
// produce cada cambio. settings.js solo conecta esto con la página.
import { CHOICES, RANGES, DEFAULTS, PALETTES, ICONS, normalizeSettings, buildView } from './core.js';
import { esc } from './render.js';

/* Claves de comportamiento que "Restablecer diseño" no toca. */
export const BEHAVIOUR_KEYS = ['compact', 'pinned', 'notifications', 'wslDistro'];

export const SECTIONS = [
  { t: 'General', open: true, c: [
    { type: 'autostart' },
    { type: 'toggle', k: 'notifications', l: 'Avisar cuando una cuota baje del umbral crítico' },
    { type: 'button', id: 'test-notify', l: 'Probar aviso' },
    { type: 'toggle', k: 'pinned', l: 'Widget fijado (encima de otras ventanas y sin poder moverlo)' },
    { type: 'toggle', k: 'compact', l: 'Widget en modo compacto' },
    { type: 'text', k: 'wslDistro', l: 'Distribución de WSL', ph: 'Vacío = distribución predeterminada' },
  ] },
  { t: 'Icono', open: true, c: [{ type: 'icons', k: 'icon' }] },
  { t: 'Tema y fondo', c: [
    { type: 'seg', k: 'theme', l: 'Tema' },
    { type: 'seg', k: 'wallpaper', l: 'Fondo de escritorio (solo vista previa)' },
    { type: 'range', k: 'opacity', l: 'Opacidad del panel' },
    { type: 'toggle', k: 'blur', l: 'Desenfoque acrílico del escritorio' },
    { type: 'range', k: 'radius', l: 'Redondeo de esquinas' },
    { type: 'range', k: 'width', l: 'Ancho del widget' },
    { type: 'toggle', k: 'shadow', l: 'Sombra' },
    { type: 'note', l: 'Con el desenfoque activo, Windows 11 recorta las esquinas de la ventana a 0, 4 u 8 px.' },
  ] },
  { t: 'Colores', c: [
    { type: 'seg', k: 'palette', l: 'Paleta', skip: ['custom'] },
    { type: 'colors' },
    { type: 'toggle', k: 'thresholds', l: 'Cambiar color al bajar de umbral' },
    { type: 'range', k: 'warn', l: 'Umbral de aviso' },
    { type: 'range', k: 'crit', l: 'Umbral crítico' },
    { type: 'color2' },
  ] },
  { t: 'Disposición', c: [
    { type: 'seg', k: 'layout', l: 'Distribución' },
    { type: 'seg', k: 'cellStyle', l: 'Fondo de tarjeta' },
    { type: 'seg', k: 'cellOrient', l: 'Orientación de tarjeta' },
    { type: 'range', k: 'gap', l: 'Separación' },
    { type: 'toggle', k: 'groupHeaders', l: 'Mostrar nombre de suscripción' },
  ] },
  { t: 'Anillos', c: [
    { type: 'range', k: 'ringSize', l: 'Tamaño' },
    { type: 'range', k: 'ringStroke', l: 'Grosor' },
    { type: 'seg', k: 'arc', l: 'Forma' },
    { type: 'seg', k: 'cap', l: 'Extremos' },
    { type: 'seg', k: 'dir', l: 'Sentido de llenado' },
    { type: 'range', k: 'trackOp', l: 'Visibilidad del fondo del anillo' },
    { type: 'toggle', k: 'glow', l: 'Brillo (glow)' },
  ] },
  { t: 'Texto del anillo', c: [
    { type: 'seg', k: 'center', l: 'Contenido central' },
    { type: 'range', k: 'pctScale', l: 'Tamaño del número' },
    { type: 'seg', k: 'pctWeight', l: 'Grosor del número' },
    { type: 'toggle', k: 'pctSymbol', l: 'Mostrar símbolo %' },
  ] },
  { t: 'Reinicio y cabecera', c: [
    { type: 'seg', k: 'reset', l: 'Formato del reinicio' },
    { type: 'toggle', k: 'clockIcon', l: 'Icono de reloj' },
    { type: 'text', k: 'title', l: 'Título' },
    { type: 'toggle', k: 'showLogo', l: 'Mostrar icono en cabecera' },
    { type: 'toggle', k: 'showUpdated', l: 'Mostrar "hace 1 min"' },
    { type: 'toggle', k: 'showButtons', l: 'Mostrar botones' },
  ] },
  { t: 'Tipografía', c: [
    { type: 'seg', k: 'font', l: 'Fuente' },
    { type: 'range', k: 'titleSize', l: 'Tamaño de títulos' },
    { type: 'range', k: 'labelSize', l: 'Tamaño de etiquetas' },
    { type: 'toggle', k: 'monoNums', l: 'Números monoespaciados' },
  ] },
  { t: 'Modo compacto', c: [
    { type: 'range', k: 'compactSize', l: 'Tamaño de anillo' },
    { type: 'range', k: 'compactFont', l: 'Tamaño del número' },
    { type: 'seg', k: 'compactWeight', l: 'Grosor del número' },
    { type: 'toggle', k: 'compactLabels', l: 'Etiquetas debajo' },
    { type: 'toggle', k: 'compactSeparators', l: 'Separadores entre suscripciones' },
  ] },
  { t: 'Bandeja', c: [
    { type: 'range', k: 'trayRingSize', l: 'Tamaño de anillos en el panel' },
    { type: 'toggle', k: 'trayBadge', l: 'Punto rojo en el icono si hay cuota crítica' },
  ] },
];

/* ------------------------------------------------------------ controles */
const segButtons = (c, v) => Object.entries(CHOICES[c.k])
  .filter(([val]) => !(c.skip || []).includes(val))
  .map(([val, lab]) => `<button data-val="${val}" class="${String(v) === val ? 'on' : ''}">${lab}</button>`).join('');

function rangeControl(c, v) {
  const [min, max, u] = RANGES[c.k];
  return `<div class="ctl"><div class="ctl-label"><span>${c.l}</span><b id="rv-${c.k}">${v}${u}</b></div><input type="range" data-range="${c.k}" data-u="${u}" min="${min}" max="${max}" value="${v}"></div>`;
}

const SUBSCRIPTION_COLORS = [['claude', 'Claude'], ['gemini', 'Gemini'], ['pool', 'Cl & GPT']];

const iconButtons = S => Object.entries(ICONS)
  .map(([id, i]) => `<button class="iconbtn ${S.icon === id ? 'on' : ''}" data-icon="${id}" title="${id} · ${i.name}"><svg width="30" height="30" viewBox="0 0 24 24">${i.svg(S.colors, '#f2f2f5', 'rgba(255,255,255,.18)')}</svg></button>`).join('');

/* Un pintor por tipo de control: (control, valor actual, ajustes, extra) -> HTML. */
const CONTROLS = {
  seg: (c, v) => `<div class="ctl"><div class="ctl-label">${c.l}</div><div class="seg" data-seg="${c.k}">${segButtons(c, v)}</div></div>`,
  range: rangeControl,
  toggle: (c, v) => `<label class="toggle"><span>${c.l}</span><input type="checkbox" data-toggle="${c.k}" ${v ? 'checked' : ''}></label>`,
  text: (c, v) => `<div class="ctl"><div class="ctl-label">${c.l}</div><input type="text" data-text="${c.k}" value="${esc(v)}" placeholder="${esc(c.ph ?? '')}"></div>`,
  note: c => `<div class="hint">${c.l}</div>`,
  button: c => `<div class="flex items-center gap-2"><button class="btn" id="${c.id}">${c.l}</button><span class="status" id="${c.id}-status"></span></div>`,
  autostart: (c, v, S, extra) => `<label class="toggle"><span>Arrancar con Windows</span><input type="checkbox" id="autostart" ${extra.autostart ? 'checked' : ''}></label>`,
  colors: (c, v, S) => `<div class="ctl"><div class="ctl-label">Colores por suscripción</div><div class="colors">${SUBSCRIPTION_COLORS.map(([k, l]) => `<label><input type="color" data-color="${k}" value="${S.colors[k]}">${l}</label>`).join('')}</div></div>`,
  color2: (c, v, S) => `<div class="colors two"><label><input type="color" data-scolor="warnColor" value="${S.warnColor}">Color aviso</label><label><input type="color" data-scolor="critColor" value="${S.critColor}">Color crítico</label></div>`,
  icons: (c, v, S) => `<div class="icons">${iconButtons(S)}</div><div class="hint">Seleccionado: <b style="color:var(--foreground);font-weight:500">${S.icon} · ${ICONS[S.icon].name}</b></div>`,
};

/** HTML de un control con el valor actual. `extra.autostart` es el estado real del sistema. */
export const controlHTML = (c, S, extra) => CONTROLS[c.type](c, S[c.k], S, extra);

/** Todas las secciones; `openState` guarda las que el usuario abrió o cerró. */
export const sectionsHTML = (S, openState, extra) => SECTIONS.map((s, i) => `<details data-sec="${i}" ${(openState[i] ?? s.open) ? 'open' : ''}>
      <summary><span>${s.t}</span><svg class="ico chev" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></summary>
      <div class="sec">${s.c.map(c => controlHTML(c, S, extra)).join('')}</div></details>`).join('');

/* ------------------------------------------------------------ cambios */
/** Elegir una opción de un selector; una paleta trae sus tres colores. */
export function patchForSegment(key, raw) {
  const value = typeof DEFAULTS[key] === 'number' ? Number(raw) : raw;
  return key === 'palette' ? { palette: value, colors: { ...PALETTES[value] } } : { [key]: value };
}

/* Qué campo es (por su data-*) y qué parche produce su valor. */
const INPUT_PATCHES = [
  ['range', (k, value) => ({ [k]: Number(value) })],
  ['text', (k, value) => ({ [k]: value })],
  ['color', (k, value, S) => ({ colors: { ...S.colors, [k]: value }, palette: 'custom' })],
  ['scolor', (k, value) => ({ [k]: value })],
];

/** Parche para un campo editado, o null si el elemento no es un control. */
export function patchForInput(dataset, value, S) {
  const found = INPUT_PATCHES.find(([field]) => dataset[field]);
  return found ? found[1](dataset[found[0]], value, S) : null;
}

const withoutBehaviour = settings => Object.fromEntries(Object.entries(settings).filter(([k]) => !BEHAVIOUR_KEYS.includes(k)));

/** Valores por defecto del diseño (copia), sin tocar el comportamiento. */
export const visualDefaults = () => structuredClone(withoutBehaviour(DEFAULTS));

/** Configuración pegada (p. ej. la exportada por el configurador). Lanza si no es JSON. */
export const importSettings = text => withoutBehaviour(normalizeSettings(JSON.parse(text)));

const SHEETS = {
  export: S => ({ title: 'Tu configuración', action: 'Copiar', readOnly: true, value: JSON.stringify(S, null, 2) }),
  import: () => ({ title: 'Pega una configuración', action: 'Aplicar', readOnly: false, value: '' }),
};

export const sheetTexts = (mode, S) => SHEETS[mode](S);

/* ------------------------------------------------------------ vista previa */
/** Vista con el consumo simulado aplicado (solo para la vista previa). */
export const simulatedView = (usage, sim) => buildView(usage.snapshot)
  .map(s => ({ ...s, items: s.items.map(i => ({ ...i, pct: Math.max(0, i.pct * (1 - sim / 100)) })) }));

export const labelColor = S => (S.wallpaper === 'claro' ? '#4b5563' : '#9a9aa8');

/** Ajustes llegados de otra ventana, o null si hay cambios locales sin guardar o no cambia nada. */
export function adoptRemote(raw, S, pending) {
  const next = normalizeSettings(raw);
  const same = JSON.stringify(next) === JSON.stringify(S);
  return Object.keys(pending).length || same ? null : next;
}
