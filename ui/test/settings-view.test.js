// La ventana de Ajustes: qué controles pinta y qué parche guarda cada cambio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, DEFAULTS, PALETTES } from '../js/core.js';
import {
  SECTIONS, controlHTML, sectionsHTML, patchForSegment, patchForInput, visualDefaults,
  importSettings, sheetTexts, simulatedView, labelColor, adoptRemote,
} from '../js/settings-view.js';

const S = normalizeSettings({ theme: 'medianoche', opacity: 70, glow: true, title: 'Mis <cuotas>', icon: 'C' });
const control = (c, extra = {}) => controlHTML(c, S, { autostart: false, ...extra });

test('cada sección del configurador está en Ajustes, más General', () => {
  assert.deepEqual(SECTIONS.map(s => s.t), ['General', 'Icono', 'Tema y fondo', 'Colores', 'Disposición', 'Anillos',
    'Texto del anillo', 'Reinicio y cabecera', 'Tipografía', 'Modo compacto', 'Bandeja']);
  const keys = SECTIONS.flatMap(s => s.c.map(c => c.k)).filter(Boolean);
  const missing = Object.keys(DEFAULTS).filter(k => !keys.includes(k) && k !== 'colors' && !k.endsWith('Color'));
  assert.deepEqual(missing, [], 'toda opción tiene un control');
});

test('un selector marca la opción actual y puede ocultar opciones', () => {
  const html = control({ type: 'seg', k: 'theme', l: 'Tema' });
  assert.match(html, /data-seg="theme"/);
  assert.match(html, /<button data-val="medianoche" class="on">Medianoche<\/button>/);
  assert.match(html, /<button data-val="claro" class="">Claro<\/button>/);
  assert.doesNotMatch(control({ type: 'seg', k: 'palette', l: 'Paleta', skip: ['custom'] }), /Personalizada/);
});

test('un deslizador muestra valor, unidad y límites', () => {
  const html = control({ type: 'range', k: 'opacity', l: 'Opacidad' });
  assert.match(html, /<b id="rv-opacity">70%<\/b>/);
  assert.match(html, /data-range="opacity" data-u="%" min="30" max="100" value="70"/);
});

test('interruptores, texto escapado, notas y botones', () => {
  assert.match(control({ type: 'toggle', k: 'glow', l: 'Brillo' }), /data-toggle="glow" checked/);
  assert.doesNotMatch(control({ type: 'toggle', k: 'pinned', l: 'Fijar' }), /checked/);
  assert.match(control({ type: 'text', k: 'title', l: 'Título', ph: 'x' }), /value="Mis &lt;cuotas&gt;" placeholder="x"/);
  assert.match(control({ type: 'text', k: 'wslDistro', l: 'Distro' }), /placeholder=""/);
  assert.match(control({ type: 'note', l: 'Aviso' }), /<div class="hint">Aviso<\/div>/);
  assert.match(control({ type: 'button', id: 'test-notify', l: 'Probar' }), /id="test-notify-status"/);
});

test('el arranque con Windows refleja el estado real del sistema', () => {
  assert.match(control({ type: 'autostart' }, { autostart: true }), /id="autostart" checked/);
  assert.doesNotMatch(control({ type: 'autostart' }), /checked/);
});

test('colores por suscripción, de umbral e iconos', () => {
  assert.match(control({ type: 'colors' }), new RegExp(`data-color="gemini" value="${PALETTES.marca.gemini}"`));
  assert.match(control({ type: 'color2' }), /data-scolor="critColor" value="#EF4444"/);
  const icons = control({ type: 'icons' });
  assert.equal(icons.match(/data-icon=/g).length, 8);
  assert.match(icons, /class="iconbtn on" data-icon="C"/);
  assert.match(icons, /C · Donut segmentado/);
});

test('las secciones recuerdan si están abiertas', () => {
  const closed = sectionsHTML(S, {}, { autostart: false });
  assert.match(closed, /<details data-sec="0" open>/);
  assert.match(closed, /<details data-sec="2" >/);
  const opened = sectionsHTML(S, { 0: false, 2: true }, { autostart: false });
  assert.match(opened, /<details data-sec="0" >/);
  assert.match(opened, /<details data-sec="2" open>/);
});

test('elegir paleta copia sus colores; los valores numéricos se guardan como números', () => {
  assert.deepEqual(patchForSegment('palette', 'neon'), { palette: 'neon', colors: PALETTES.neon });
  assert.deepEqual(patchForSegment('arc', '270'), { arc: 270 });
  assert.deepEqual(patchForSegment('theme', 'claro'), { theme: 'claro' });
});

test('cada tipo de campo produce su parche', () => {
  assert.deepEqual(patchForInput({ range: 'width' }, '360', S), { width: 360 });
  assert.deepEqual(patchForInput({ text: 'title' }, 'Hola', S), { title: 'Hola' });
  assert.deepEqual(patchForInput({ color: 'pool' }, '#000000', S), { colors: { ...S.colors, pool: '#000000' }, palette: 'custom' });
  assert.deepEqual(patchForInput({ scolor: 'warnColor' }, '#111111', S), { warnColor: '#111111' });
  assert.equal(patchForInput({}, 'x', S), null);
});

test('restablecer el diseño no toca el comportamiento', () => {
  const reset = visualDefaults();
  assert.equal(reset.theme, DEFAULTS.theme);
  for (const k of ['compact', 'pinned', 'notifications', 'wslDistro']) assert.equal(k in reset, false, k);
  reset.colors.claude = '#000000';
  assert.equal(DEFAULTS.colors.claude, PALETTES.marca.claude, 'devuelve una copia');
});

test('importar acepta el JSON del configurador y respeta el comportamiento', () => {
  const imported = importSettings(JSON.stringify({ theme: 'claro', blur: 24, pinned: true }));
  assert.equal(imported.theme, 'claro');
  assert.equal(imported.blur, true);
  assert.equal('pinned' in imported, false);
  assert.throws(() => importSettings('{ roto'), SyntaxError);
});

test('la hoja de exportar e importar', () => {
  const exp = sheetTexts('export', S);
  assert.equal(exp.title, 'Tu configuración');
  assert.equal(exp.action, 'Copiar');
  assert.equal(exp.readOnly, true);
  assert.deepEqual(JSON.parse(exp.value), S);
  assert.deepEqual(sheetTexts('import', S), { title: 'Pega una configuración', action: 'Aplicar', readOnly: false, value: '' });
});

test('simular consumo reduce las cuotas de la vista previa sin bajar de 0', () => {
  const usage = { snapshot: { fetched_at: 'x', providers: [{ id: 'claude', name: 'Claude', groups: [{ id: 'claude', name: null, buckets: [
    { id: 'a', window: '5h', remaining: 80 }, { id: 'b', window: 'weekly', remaining: 10 }] }] }] } };
  assert.deepEqual(simulatedView(usage, 50)[0].items.map(i => i.pct), [40, 5]);
  assert.deepEqual(simulatedView(usage, 0)[0].items.map(i => i.pct), [80, 10]);
  assert.deepEqual(simulatedView(usage, 100)[0].items.map(i => i.pct), [0, 0]);
});

test('las etiquetas de la vista previa se leen sobre fondo claro y oscuro', () => {
  assert.equal(labelColor(normalizeSettings({ wallpaper: 'claro' })), '#4b5563');
  assert.equal(labelColor(normalizeSettings({ wallpaper: 'azul' })), '#9a9aa8');
});

test('solo se adoptan cambios de otras ventanas cuando no hay nada pendiente y algo cambió', () => {
  const remote = { ...S, pinned: true };
  assert.deepEqual(adoptRemote(remote, S, {}), normalizeSettings(remote));
  assert.equal(adoptRemote(remote, S, { width: 300 }), null);
  assert.equal(adoptRemote({ ...S }, S, {}), null);
});
