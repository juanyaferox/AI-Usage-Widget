// Ventana de Ajustes: conecta los controles y la vista previa (settings-view.js,
// render.js) con la página. Cada cambio se guarda como parche en el backend.
import * as bridge from './bridge.js';
import { WALLPAPERS, normalizeSettings } from './core.js';
import { widgetHTML, compactHTML, trayHTML } from './render.js';
import { paintContext } from './interaction.js';
import {
  sectionsHTML, patchForSegment, patchForInput, visualDefaults, importSettings, sheetTexts,
  simulatedView, labelColor, adoptRemote,
} from './settings-view.js';

let S = normalizeSettings(await bridge.getSettings());
let usage = await bridge.getUsage();
let autostart = await bridge.getAutostart().catch(() => false);
let sim = 0;
let pending = {};
let saveTimer = 0;
const openState = {};
const $ = id => document.getElementById(id);

/* ------------------------------------------------------------ guardado */
/* Agrupa los cambios rápidos (deslizadores) en un solo parche cada 150 ms. */
function save(patch) {
  Object.assign(pending, patch);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}

async function flush() {
  const patch = pending;
  pending = {};
  await bridge.updateSettings(patch).catch(e => bridge.logError('guardar', e));
}

/* ------------------------------------------------------------ pintado */
function renderControls() {
  const el = $('controls');
  const scroll = el.scrollTop;
  el.innerHTML = sectionsHTML(S, openState, { autostart });
  el.scrollTop = scroll;
  document.documentElement.dataset.theme = S.theme;
}

function renderPreview() {
  const view = simulatedView(usage, sim);
  const ctx = paintContext(usage, new Date(), false);
  $('desk').style.background = WALLPAPERS[S.wallpaper];
  document.querySelectorAll('.plabel').forEach(e => { e.style.color = labelColor(S); });
  $('pv-widget').innerHTML = widgetHTML(view, S, ctx);
  $('pv-compact').innerHTML = compactHTML(view, S, ctx);
  $('pv-tray').innerHTML = trayHTML(view, S, ctx);
}

/* Aplica un cambio local: vista previa al momento y guardado agrupado. */
function set(patch, controls) {
  S = normalizeSettings({ ...S, ...patch });
  save(patch);
  if (controls) renderControls();
  renderPreview();
}

async function testNotification() {
  const status = $('test-notify-status');
  status.textContent = await bridge.notify('AI Usage', 'Así se verán los avisos cuando una cuota baje del umbral crítico.')
    .then(() => 'Enviado', err => `No se pudo enviar: ${err}`);
}

async function toggleAutostart(el) {
  autostart = await bridge.setAutostart(el.checked).catch(err => { bridge.logError('autostart', err); return !el.checked; });
  el.checked = autostart;
}

/* ------------------------------------------------------------ eventos de los controles */
/* Cada clic se atiende por el primer selector que casa con el elemento pulsado. */
const CLICKS = [
  ['[data-seg] button', b => set(patchForSegment(b.parentElement.dataset.seg, b.dataset.val), true)],
  ['[data-icon]', b => set({ icon: b.dataset.icon }, true)],
  ['#test-notify', testNotification],
];

$('controls').addEventListener('click', e => {
  const hit = CLICKS.map(([sel, fn]) => [e.target.closest(sel), fn]).find(([el]) => el);
  hit?.[1](hit[0]);
});

$('controls').addEventListener('input', e => {
  const patch = patchForInput(e.target.dataset, e.target.value, S);
  if (patch) set(patch, false);
  const label = e.target.dataset.range && $(`rv-${e.target.dataset.range}`);
  if (label) label.textContent = e.target.value + e.target.dataset.u;
});

/* Interruptores; tras elegir un color se repinta para marcar la paleta "Personalizada". */
const CHANGES = [
  [el => el.dataset.toggle, el => set({ [el.dataset.toggle]: el.checked }, el.dataset.toggle === 'blur')],
  [el => el.dataset.color, () => renderControls()],
  [el => el.id === 'autostart', toggleAutostart],
];

$('controls').addEventListener('change', e => {
  CHANGES.filter(([when]) => when(e.target)).forEach(([, run]) => run(e.target));
});

$('controls').addEventListener('toggle', e => {
  if (e.target.dataset.sec !== undefined) openState[e.target.dataset.sec] = e.target.open;
}, true);

$('sim').addEventListener('input', e => {
  sim = Number(e.target.value);
  $('simv').textContent = `${sim} %`;
  renderPreview();
});

$('reset').addEventListener('click', () => set(visualDefaults(), true));

/* ------------------------------------------------------------ exportar / importar */
let sheetMode = 'export';

function openSheet(mode) {
  const texts = sheetTexts(mode, S);
  sheetMode = mode;
  $('sheet-title').textContent = texts.title;
  $('sheet-action').textContent = texts.action;
  $('sheet-json').readOnly = texts.readOnly;
  $('sheet-json').value = texts.value;
  $('sheet-status').textContent = '';
  $('sheet').classList.add('open');
  $('sheet-json').focus();
}

async function copySheet() {
  $('sheet-json').select();
  await navigator.clipboard.writeText($('sheet-json').value).catch(() => document.execCommand('copy'));
  $('sheet-status').textContent = 'Copiado';
}

function applySheet() {
  try {
    set(importSettings($('sheet-json').value), true);
    $('sheet').classList.remove('open');
  } catch (err) {
    $('sheet-status').textContent = `JSON no válido: ${err.message}`;
  }
}

const SHEET_ACTIONS = { export: copySheet, import: applySheet };

$('export').addEventListener('click', () => openSheet('export'));
$('import').addEventListener('click', () => openSheet('import'));
$('sheet-close').addEventListener('click', () => $('sheet').classList.remove('open'));
$('sheet-action').addEventListener('click', () => SHEET_ACTIONS[sheetMode]());

/* ------------------------------------------------------------ cambios de otras ventanas */
await bridge.onEvent('settings', raw => {
  const next = adoptRemote(raw, S, pending);
  if (!next) return;
  S = next;
  renderControls();
  renderPreview();
});
await bridge.onEvent('usage', u => { usage = u; renderPreview(); });
setInterval(renderPreview, 30_000);

renderControls();
renderPreview();
