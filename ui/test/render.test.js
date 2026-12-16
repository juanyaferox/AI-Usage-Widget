import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, buildView } from '../js/core.js';
import { ring, widgetHTML, compactHTML, trayHTML, iconMarkup, trayIconSvg } from '../js/render.js';

const NOW = new Date('2026-12-16T14:00:00Z');
const SNAP = {
  fetched_at: '2026-12-16T13:58:00Z',
  providers: [
    { id: 'claude', name: 'Claude', error: null, groups: [{ id: 'claude', name: null, buckets: [
      { id: 'c5', window: '5h', remaining: 72, resets_at: '2026-12-16T16:14:00Z' },
      { id: 'cw', window: 'weekly', remaining: 5, resets_at: '2026-12-18T03:00:00Z' }] }] },
    { id: 'antigravity', name: 'Antigravity', error: 'Antigravity no tiene sesion <b>iniciada</b>', groups: [] },
  ],
};
const ctx = { now: NOW, fetchedAt: SNAP.fetched_at, fetching: false, error: null };
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const progress = svg => svg.match(/<circle [^>]*class="ring"[^>]*>/)?.[0] ?? null;
const dash = el => el.match(/stroke-dasharray="([\d.]+) ([\d.]+)"/).slice(1).map(Number);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test('el anillo lleno al 100 %, a medias al 50 % y vacío al 0 %', () => {
  const S = normalizeSettings({});
  const C = 2 * Math.PI * ((64 - 6) / 2);
  const full = ring(100, '#D97757', 64, 6, S);
  dash(progress(full)).forEach(v => near(v, C));
  near(dash(progress(ring(50, '#D97757', 64, 6, S)))[0], C / 2);
  assert.equal(progress(ring(0, '#D97757', 64, 6, S)), null);
  assert.match(full, />100%</);
  assert.match(full, /cx="32" cy="32" r="29"/);
});

test('un arco de 270° deja abierta la parte de abajo', () => {
  const C = 2 * Math.PI * 29;
  const svg = ring(100, '#D97757', 64, 6, normalizeSettings({ arc: 270 }));
  near(dash(progress(svg))[0], C * 0.75);
  near(dash(svg)[0], C * 0.75);
});

test('tamaños derivados del número central y de la etiqueta "libre"', () => {
  const S = normalizeSettings({ center: 'pctlabel' });
  assert.match(ring(50, '#fff', 64, 6, S), /font-size="15.36"/);
  assert.match(ring(50, '#fff', 64, 6, S), /font-size="8">libre/);
  assert.match(ring(50, '#fff', 100, 6, S), /font-size="12">libre/);
  assert.match(ring(50, '#fff', 64, 10, normalizeSettings({ glow: true })), /drop-shadow\(0 0 6px/);
  assert.match(ring(50, '#fff', 64, 2, normalizeSettings({ glow: true })), /drop-shadow\(0 0 2px/);
});

test('el anillo crítico usa el color crítico', () => {
  const S = normalizeSettings({});
  assert.match(ring(5, '#D97757', 64, 6, S), new RegExp(`stroke="${S.critColor}"`));
});

test('el widget muestra cada cuota con su reinicio y sin emojis ni etiquetas de herramienta', () => {
  const S = normalizeSettings({});
  const html = widgetHTML(buildView(SNAP), S, ctx);
  for (const txt of ['Claude', 'Sesión 5 h', 'Semanal', '72%', '5%', 'en 2 h 14 min', 'hace 2 min']) {
    assert.ok(html.includes(txt), `falta ${txt}`);
  }
  assert.doesNotMatch(html, EMOJI);
  assert.doesNotMatch(html, /Claude Code|>agy</);
});

test('los textos externos se escapan', () => {
  const S = normalizeSettings({ title: '<script>x</script>' });
  const html = widgetHTML(buildView(SNAP), S, ctx);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&lt;b&gt;iniciada&lt;/b&gt;'));
  assert.doesNotMatch(html, /<script>/);
});

test('sin datos todavía muestra que está consultando', () => {
  const html = widgetHTML([], normalizeSettings({}), { ...ctx, fetchedAt: null, fetching: true });
  assert.match(html, /Consultando cuotas/);
});

test('el modo compacto usa números pequeños, sin negrita y separados del anillo', () => {
  const S = normalizeSettings({});
  const html = compactHTML(buildView(SNAP), S, ctx);
  assert.match(html, /font-size="9" font-weight="400"/);
  assert.match(html, /data-action="expand"/);
});

test('el panel de la bandeja tiene las cuatro acciones', () => {
  const html = trayHTML(buildView(SNAP), normalizeSettings({}), ctx);
  for (const a of ['refresh', 'widget', 'settings', 'quit']) assert.match(html, new RegExp(`data-action="${a}"`));
  assert.match(html, /72 %/);
});

test('el icono se adapta al tema claro', () => {
  const dark = iconMarkup(normalizeSettings({ icon: 'H' }));
  const light = iconMarkup(normalizeSettings({ icon: 'H', theme: 'claro' }));
  assert.match(dark, /#f2f2f5/);
  assert.match(light, /#1b1b22/);
});

test('con acrílico nativo el panel usa el radio que recorta Windows', () => {
  const view = buildView(SNAP);
  const radius = html => Number(html.match(/border-radius:(\d+(?:\.\d+)?)px/)[1]);
  const native = { ...ctx, native: true };
  assert.equal(radius(widgetHTML(view, normalizeSettings({ radius: 16 }), native)), 8);
  assert.equal(radius(widgetHTML(view, normalizeSettings({ radius: 5 }), native)), 4);
  assert.equal(radius(widgetHTML(view, normalizeSettings({ radius: 0 }), native)), 0);
  assert.equal(radius(compactHTML(view, normalizeSettings({}), native)), 8);
  assert.equal(radius(trayHTML(view, normalizeSettings({}), native)), 8);
  // Sin acrílico (o en la vista previa) se respeta el diseño.
  assert.equal(radius(widgetHTML(view, normalizeSettings({ radius: 16, blur: false }), native)), 16);
  assert.equal(radius(widgetHTML(view, normalizeSettings({ radius: 16 }), ctx)), 16);
  assert.equal(radius(compactHTML(view, normalizeSettings({ blur: false }), native)), 26);
});

test('el icono de la bandeja lleva el punto rojo solo si hay cuota crítica y está activado', () => {
  const S = normalizeSettings({});
  const view = buildView(SNAP);
  const badge = /<circle cx="19" cy="5" r="4.2" fill="#EF4444"/;
  assert.match(trayIconSvg(S, view, false, 24), badge);
  assert.match(trayIconSvg(S, view, false, 24), /width="24" height="24"/);
  assert.doesNotMatch(trayIconSvg({ ...S, trayBadge: false }, view, false, 24), badge);
  assert.doesNotMatch(trayIconSvg({ ...S, crit: 1 }, view, false, 24), badge);
  assert.match(trayIconSvg(S, view, true, 24), /stroke="#f3f3f3"/);
  assert.match(trayIconSvg(S, view, true, 24), /#1b1b22/, 'primer plano oscuro en barra clara');
});

test('el arco de progreso aparece en cuanto el anillo deja de mostrar 0 %', () => {
  const S = normalizeSettings({});
  assert.equal(progress(ring(0.4, '#D97757', 64, 6, S)), null, 'se lee "0%"');
  assert.match(ring(0.4, '#D97757', 64, 6, S), />0%</);
  assert.notEqual(progress(ring(0.5, '#D97757', 64, 6, S)), null, 'se lee "1%"');
});
