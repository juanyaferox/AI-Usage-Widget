import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, buildView } from '../js/core.js';
import { ring, widgetHTML, compactHTML, trayHTML, iconMarkup } from '../js/render.js';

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

test('el anillo lleno al 100 % y vacío al 0 %', () => {
  const S = normalizeSettings({});
  const full = ring(100, '#D97757', 64, 6, S);
  const r = (64 - 6) / 2, C = 2 * Math.PI * r;
  assert.match(full, new RegExp(`stroke-dasharray="${C} ${C}"`));
  assert.doesNotMatch(ring(0, '#D97757', 64, 6, S), /stroke="#D97757"/);
  assert.match(full, />100%</);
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
