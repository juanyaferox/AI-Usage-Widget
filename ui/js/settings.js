// Ventana de Ajustes: controles del configurador aprobado + opciones de sistema,
// con vista previa en vivo. Cada cambio se guarda como parche en el backend.
import * as bridge from './bridge.js';
import { CHOICES, RANGES, DEFAULTS, PALETTES, WALLPAPERS, ICONS, normalizeSettings, buildView } from './core.js';
import { widgetHTML, compactHTML, trayHTML, esc } from './render.js';

/* Claves de comportamiento que "Restablecer diseño" no toca. */
const BEHAVIOUR_KEYS = ['compact', 'pinned', 'notifications', 'wslDistro'];

const SECTIONS = [
  { t: 'General', open: true, c: [
    { type: 'autostart' },
    { type: 'toggle', k: 'notifications', l: 'Avisar cuando una cuota baje del umbral crítico' },
    { type: 'button', id: 'test-notify', l: 'Probar aviso' },
    { type: 'toggle', k: 'pinned', l: 'Widget siempre visible (encima de otras ventanas)' },
    { type: 'toggle', k: 'compact', l: 'Widget en modo compacto' },
    { type: 'text', k: 'wslDistro', l: 'Distribución de WSL', ph: 'Vacío = distribución predeterminada' },
  ] },
  { t: 'Icono', open: true, c: [{ type: 'icons' }] },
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

let S = normalizeSettings(await bridge.getSettings());
let usage = await bridge.getUsage();
let autostart = await bridge.getAutostart().catch(() => false);
let sim = 0;
let pending = {};
let saveTimer = 0;
const openState = {};

/* ------------------------------------------------------------ guardado */
function save(patch) {
  Object.assign(pending, patch);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}

async function flush() {
  const patch = pending;
  pending = {};
  if (Object.keys(patch).length) await bridge.updateSettings(patch).catch(e => bridge.logError('guardar', e));
}

/* ------------------------------------------------------------ controles */
function controlHTML(c) {
  const v = S[c.k];
  switch (c.type) {
    case 'seg': return `<div class="ctl"><div class="ctl-label">${c.l}</div><div class="seg" data-seg="${c.k}">${Object.entries(CHOICES[c.k]).filter(([val]) => !(c.skip || []).includes(val)).map(([val, lab]) => `<button data-val="${val}" class="${String(v) === val ? 'on' : ''}">${lab}</button>`).join('')}</div></div>`;
    case 'range': { const [min, max, u] = RANGES[c.k]; return `<div class="ctl"><div class="ctl-label"><span>${c.l}</span><b id="rv-${c.k}">${v}${u}</b></div><input type="range" data-range="${c.k}" data-u="${u}" min="${min}" max="${max}" value="${v}"></div>`; }
    case 'toggle': return `<label class="toggle"><span>${c.l}</span><input type="checkbox" data-toggle="${c.k}" ${v ? 'checked' : ''}></label>`;
    case 'text': return `<div class="ctl"><div class="ctl-label">${c.l}</div><input type="text" data-text="${c.k}" value="${esc(v)}" placeholder="${esc(c.ph || '')}"></div>`;
    case 'note': return `<div class="hint">${c.l}</div>`;
    case 'button': return `<div class="flex items-center gap-2"><button class="btn" id="${c.id}">${c.l}</button><span class="status" id="${c.id}-status"></span></div>`;
    case 'autostart': return `<label class="toggle"><span>Arrancar con Windows</span><input type="checkbox" id="autostart" ${autostart ? 'checked' : ''}></label>`;
    case 'colors': return `<div class="ctl"><div class="ctl-label">Colores por suscripción</div><div class="colors">${[['claude', 'Claude'], ['gemini', 'Gemini'], ['pool', 'Cl & GPT']].map(([k, l]) => `<label><input type="color" data-color="${k}" value="${S.colors[k]}">${l}</label>`).join('')}</div></div>`;
    case 'color2': return `<div class="colors two"><label><input type="color" data-scolor="warnColor" value="${S.warnColor}">Color aviso</label><label><input type="color" data-scolor="critColor" value="${S.critColor}">Color crítico</label></div>`;
    case 'icons': return `<div class="icons">${Object.entries(ICONS).map(([id, i]) => `<button class="iconbtn ${S.icon === id ? 'on' : ''}" data-icon="${id}" title="${id} · ${i.name}"><svg width="30" height="30" viewBox="0 0 24 24">${i.svg(S.colors, '#f2f2f5', 'rgba(255,255,255,.18)')}</svg></button>`).join('')}</div><div class="hint">Seleccionado: <b style="color:var(--foreground);font-weight:500">${S.icon} · ${ICONS[S.icon].name}</b></div>`;
    default: return '';
  }
}

function renderControls() {
  const el = document.getElementById('controls');
  const scroll = el.scrollTop;
  el.innerHTML = SECTIONS.map((s, i) => `<details data-sec="${i}" ${(openState[i] ?? s.open) ? 'open' : ''}>
      <summary><span>${s.t}</span><svg class="ico chev" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></summary>
      <div class="sec">${s.c.map(controlHTML).join('')}</div></details>`).join('');
  el.scrollTop = scroll;
  document.documentElement.dataset.theme = S.theme === 'claro' ? 'claro' : 'oscuro';
}

/* ------------------------------------------------------------ vista previa */
function simulatedView() {
  const view = buildView(usage.snapshot);
  return view.map(s => ({ ...s, items: s.items.map(i => ({ ...i, pct: Math.max(0, i.pct * (1 - sim / 100)) })) }));
}

function renderPreview() {
  const view = simulatedView();
  const ctx = { now: new Date(), fetchedAt: usage.snapshot?.fetched_at ?? null, fetching: usage.fetching, error: usage.error, native: false };
  document.getElementById('desk').style.background = WALLPAPERS[S.wallpaper];
  document.querySelectorAll('.plabel').forEach(e => { e.style.color = S.wallpaper === 'claro' ? '#4b5563' : '#9a9aa8'; });
  document.getElementById('pv-widget').innerHTML = widgetHTML(view, S, ctx);
  document.getElementById('pv-compact').innerHTML = compactHTML(view, S, ctx);
  document.getElementById('pv-tray').innerHTML = trayHTML(view, S, ctx);
}

function set(patch, { controls = false } = {}) {
  S = normalizeSettings({ ...S, ...patch });
  save(patch);
  if (controls) renderControls();
  renderPreview();
}

/* ------------------------------------------------------------ eventos */
const ctl = document.getElementById('controls');
ctl.addEventListener('click', async e => {
  const sb = e.target.closest('[data-seg] button');
  if (sb) {
    const k = sb.parentElement.dataset.seg, raw = sb.dataset.val;
    const v = typeof DEFAULTS[k] === 'number' ? Number(raw) : raw;
    set(k === 'palette' ? { palette: v, colors: { ...PALETTES[v] } } : { [k]: v }, { controls: true });
    return;
  }
  const ib = e.target.closest('[data-icon]');
  if (ib) { set({ icon: ib.dataset.icon }, { controls: true }); return; }
  if (e.target.id === 'test-notify') {
    const status = document.getElementById('test-notify-status');
    try {
      await bridge.notify('AI Usage', 'Así se verán los avisos cuando una cuota baje del umbral crítico.');
      status.textContent = 'Enviado';
    } catch (err) {
      status.textContent = `No se pudo enviar: ${err}`;
    }
  }
});

ctl.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.range) {
    document.getElementById(`rv-${el.dataset.range}`).textContent = el.value + el.dataset.u;
    set({ [el.dataset.range]: Number(el.value) });
  } else if (el.dataset.text) {
    set({ [el.dataset.text]: el.value });
  } else if (el.dataset.color) {
    set({ colors: { ...S.colors, [el.dataset.color]: el.value }, palette: 'custom' });
  } else if (el.dataset.scolor) {
    set({ [el.dataset.scolor]: el.value });
  }
});

ctl.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.toggle) set({ [el.dataset.toggle]: el.checked }, { controls: el.dataset.toggle === 'blur' });
  if (el.dataset.color) renderControls(); // actualiza la paleta resaltada
  if (el.id === 'autostart') {
    autostart = await bridge.setAutostart(el.checked).catch(err => { bridge.logError('autostart', err); return !el.checked; });
    el.checked = autostart;
  }
});

ctl.addEventListener('toggle', e => {
  if (e.target.dataset.sec !== undefined) openState[e.target.dataset.sec] = e.target.open;
}, true);

document.getElementById('sim').addEventListener('input', e => {
  sim = Number(e.target.value);
  document.getElementById('simv').textContent = `${sim} %`;
  renderPreview();
});

document.getElementById('reset').addEventListener('click', () => {
  const visual = Object.fromEntries(Object.entries(DEFAULTS).filter(([k]) => !BEHAVIOUR_KEYS.includes(k)));
  set(structuredClone(visual), { controls: true });
});

/* Exportar / importar: el mismo JSON que el configurador de diseño. */
const sheet = document.getElementById('sheet');
const sheetJson = document.getElementById('sheet-json');
const sheetStatus = document.getElementById('sheet-status');
let sheetMode = 'export';

function openSheet(mode) {
  sheetMode = mode;
  document.getElementById('sheet-title').textContent = mode === 'export' ? 'Tu configuración' : 'Pega una configuración';
  document.getElementById('sheet-action').textContent = mode === 'export' ? 'Copiar' : 'Aplicar';
  sheetJson.readOnly = mode === 'export';
  sheetJson.value = mode === 'export' ? JSON.stringify(S, null, 2) : '';
  sheetStatus.textContent = '';
  sheet.classList.add('open');
  sheetJson.focus();
}
document.getElementById('export').addEventListener('click', () => openSheet('export'));
document.getElementById('import').addEventListener('click', () => openSheet('import'));
document.getElementById('sheet-close').addEventListener('click', () => sheet.classList.remove('open'));
document.getElementById('sheet-action').addEventListener('click', async () => {
  if (sheetMode === 'export') {
    sheetJson.select();
    try { await navigator.clipboard.writeText(sheetJson.value); } catch { document.execCommand('copy'); }
    sheetStatus.textContent = 'Copiado';
    return;
  }
  try {
    const imported = normalizeSettings(JSON.parse(sheetJson.value));
    for (const k of BEHAVIOUR_KEYS) delete imported[k];
    set(imported, { controls: true });
    sheet.classList.remove('open');
  } catch (err) {
    sheetStatus.textContent = `JSON no válido: ${err.message}`;
  }
});

/* Cambios hechos desde otras ventanas (fijar, compacto) o datos nuevos. */
await bridge.onEvent('settings', raw => {
  if (Object.keys(pending).length) return;
  const next = normalizeSettings(raw);
  if (JSON.stringify(next) === JSON.stringify(S)) return;
  S = next;
  renderControls();
  renderPreview();
});
await bridge.onEvent('usage', u => { usage = u; renderPreview(); });
setInterval(renderPreview, 30_000);

renderControls();
renderPreview();
