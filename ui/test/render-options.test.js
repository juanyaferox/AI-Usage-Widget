// Cada opción de diseño del configurador cambia lo que se pinta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, buildView } from '../js/core.js';
import { ring, widgetHTML, compactHTML, trayHTML } from '../js/render.js';

const NOW = new Date('2026-12-16T14:00:00Z');
const SNAP = {
  fetched_at: '2026-12-16T13:58:00Z',
  providers: [
    { id: 'claude', name: 'Claude', error: null, groups: [{ id: 'claude', name: null, buckets: [
      { id: 'c5', window: '5h', remaining: 72, resets_at: '2026-12-16T16:14:00Z' },
      { id: 'cw', window: 'weekly', remaining: 25, resets_at: null }] }] },
    { id: 'antigravity', name: 'Antigravity', error: 'HTTP 429', stale: true, groups: [
      { id: 'gemini', name: 'Gemini', buckets: [{ id: 'g5', window: '5h', remaining: 99, resets_at: '2026-12-17T08:00:00Z' }] },
      { id: 'pool', name: 'Claude & ChatGPT', buckets: [{ id: 'p5', window: '5h', remaining: 50, resets_at: '2026-12-16T15:00:00Z' }] }] },
  ],
};
const VIEW = buildView(SNAP);
const ctx = { now: NOW, fetchedAt: SNAP.fetched_at, fetching: false, error: null };
const S = over => normalizeSettings(over);
const widget = (over, c = ctx) => widgetHTML(VIEW, S(over), c);
const CLOCK = 'polyline points="12 6 12 12 16 14"';

test('formato del reinicio: relativo, fecha/hora, ambos u oculto', () => {
  assert.match(widget({ reset: 'rel' }), /en 2 h 14 min/);
  assert.doesNotMatch(widget({ reset: 'rel' }), /hoy 17:14/);
  assert.match(widget({ reset: 'abs' }), /hoy 17:14/);
  const both = widget({ reset: 'both' });
  assert.match(both, /en 2 h 14 min/);
  assert.match(both, /hoy 17:14/);
  assert.doesNotMatch(widget({ reset: 'none' }), /en 2 h|hoy 17/);
  assert.ok(widget({}).includes(CLOCK));
  assert.ok(!widget({ clockIcon: false }).includes(CLOCK));
});

test('una cuota sin hora de reinicio no muestra línea de reinicio', () => {
  const claudeOnly = buildView({ fetched_at: 'x', providers: [SNAP.providers[0]] });
  const html = widgetHTML(claudeOnly, S({}), ctx);
  assert.equal(html.split(CLOCK).length - 1, 1, 'solo la sesión de 5 h tiene reinicio');
});

test('texto central del anillo', () => {
  assert.match(ring(72, '#fff', 64, 6, S({ center: 'pctlabel' })), />libre</);
  assert.doesNotMatch(ring(72, '#fff', 64, 6, S({ center: 'none' })), /<text/);
  assert.match(ring(72, '#fff', 64, 6, S({ pctSymbol: false })), />72</);
  assert.match(ring(72, '#fff', 64, 6, S({ center: 'pctlabel', arc: 270 })), /y="46%"/);
  assert.match(ring(72, '#fff', 64, 6, S({ center: 'pctlabel' })), /y="44%"/);
});

test('forma, sentido, extremos, brillo y números monoespaciados del anillo', () => {
  assert.match(ring(50, '#fff', 64, 6, S({})), /rotate\(-90 32 32\)/);
  assert.match(ring(50, '#fff', 64, 6, S({ arc: 270 })), /rotate\(135 32 32\)/);
  assert.match(ring(50, '#fff', 64, 6, S({ dir: 'antihorario' })), /translate\(64 0\) scale\(-1 1\)/);
  assert.match(ring(50, '#fff', 64, 6, S({ cap: 'butt' })), /stroke-linecap="butt"/);
  assert.match(ring(50, '#fff', 64, 6, S({ glow: true })), /drop-shadow/);
  assert.doesNotMatch(ring(50, '#fff', 64, 6, S({})), /drop-shadow/);
  assert.match(ring(50, '#fff', 64, 6, S({ monoNums: true })), /Cascadia Code/);
  assert.match(ring(50, '#fff', 64, 6, S({ trackOp: 20 })), /stroke="rgba\(255,255,255,0.2\)"/);
});

test('distribución en cuadrícula, mosaico y filas', () => {
  const grid = widget({});
  assert.match(grid, /grid-cols-2/);
  assert.match(grid, />Antigravity</);
  const mosaic = widget({ layout: 'mosaic3' });
  assert.match(mosaic, /grid-cols-3/);
  assert.match(mosaic, /Claude · Sesión 5 h/);
  assert.match(mosaic, /Cl &amp; GPT · 5 h/);
  const rows = widget({ layout: 'rows' });
  assert.match(rows, /width:84px/);
  assert.match(rows, />Claude &amp; ChatGPT</);
  assert.match(widget({ layout: 'rows', reset: 'abs' }), /hoy 17:14/);
  assert.doesNotMatch(widget({ layout: 'rows', reset: 'none' }), /hoy 17:14|en 2 h/);
});

test('sin nombres de suscripción se separan los grupos con una línea', () => {
  const html = widget({ groupHeaders: false });
  assert.doesNotMatch(html, />Antigravity</);
  assert.doesNotMatch(html, />Gemini</);
  assert.match(html, /<div style="border-top:1px solid/);
  assert.doesNotMatch(widget({ layout: 'rows', groupHeaders: false }), />Antigravity</);
});

test('tarjetas: orientación y fondo', () => {
  assert.match(widget({ cellOrient: 'horizontal' }), /flex items-center gap-2 min-w-0 p-2/);
  assert.match(widget({ cellStyle: 'borde' }), /border:1px solid rgba\(255,255,255,.08\);border-radius:12px/);
  assert.doesNotMatch(widget({ cellStyle: 'ninguno' }), /background:rgba\(255,255,255,.05\)/);
  assert.match(widget({ cellStyle: 'relleno' }), /background:rgba\(255,255,255,.05\)/);
});

test('cabecera: logo, "hace", botones, estado de consulta, error y fijado', () => {
  assert.match(widget({}), /width="18" height="18"/);
  assert.doesNotMatch(widget({ showLogo: false }), /width="18" height="18"/);
  assert.doesNotMatch(widget({ showUpdated: false }), /hace 2 min/);
  assert.doesNotMatch(widget({ showButtons: false }), /data-action/);
  assert.match(widget({}, { ...ctx, fetching: true }), /wbtn spin/);
  assert.match(widget({}, { ...ctx, error: 'WSL no responde' }), /title="WSL no responde"/);
  assert.match(widget({ pinned: true }), /Dejar de fijar/);
  assert.match(widget({}), /Fijar siempre visible/);
});

test('un proveedor sin actualizar muestra sus datos y el motivo', () => {
  assert.match(widget({}), /Sin actualizar: HTTP 429/);
  const fresh = buildView({ fetched_at: 'x', providers: [{ id: 'claude', name: 'Claude', error: 'Token caducado', groups: [] }] });
  assert.match(widgetHTML(fresh, S({}), ctx), />Token caducado</);
});

test('sin datos y con error, el widget muestra el error', () => {
  assert.match(widgetHTML([], S({}), { ...ctx, fetchedAt: null, error: 'WSL no responde' }), /WSL no responde/);
});

test('píldora compacta: etiquetas, separadores y estados sin datos', () => {
  assert.match(compactHTML(VIEW, S({}), ctx), /Sem\./);
  assert.doesNotMatch(compactHTML(VIEW, S({ compactLabels: false }), ctx), /Sem\./);
  assert.match(compactHTML(VIEW, S({}), ctx), /width:1px/);
  assert.doesNotMatch(compactHTML(VIEW, S({ compactSeparators: false }), ctx), /width:1px/);
  assert.match(compactHTML([], S({}), { ...ctx, fetchedAt: null }), /Consultando…/);
  assert.match(compactHTML([], S({}), { ...ctx, error: 'x' }), /Sin datos/);
  assert.match(compactHTML(VIEW, S({ compactWeight: 700, compactFont: 12 }), ctx), /font-size="12" font-weight="700"/);
});

test('en modo compacto el origen va debajo de sus anillos con su punto de color, aunque todo esté a 0 %', () => {
  const zero = buildView({
    fetched_at: SNAP.fetched_at,
    providers: SNAP.providers.map(p => ({
      ...p,
      groups: p.groups.map(g => ({ ...g, buckets: g.buckets.map(b => ({ ...b, remaining: 0 })) })),
    })),
  });
  const S0 = S({});
  const html = compactHTML(zero, S0, ctx);
  const caption = (name, color) => new RegExp(`<span class="mt-1 flex items-center gap-1 leading-none whitespace-nowrap font-medium" style="color:#9a9aa8;font-size:10px"><i class="shrink-0" style="width:5px;height:5px;border-radius:50%;background:${color}"></i>${name}</span>`);
  let from = 0;
  for (const [name, color, ring] of [
    ['Claude', S0.colors.claude, 'Claude · Sesión 5 h: 0 %'],
    ['Antigravity · Gemini', S0.colors.gemini, 'Antigravity · Gemini · 5 h: 0 %'],
    ['Antigravity · Claude &amp; ChatGPT', S0.colors.pool, 'Antigravity · Claude &amp; ChatGPT · 5 h: 0 %'],
  ]) {
    const rings = html.indexOf(`title="${ring}"`);
    assert.ok(rings >= from, `${name}: anillos en orden`);
    assert.match(html.slice(rings), caption(name, color), `${name}: origen debajo con su color`);
    from = rings + 1;
  }
  assert.equal(html.match(/<span class="mt-1 flex items-center gap-1/g).length, 3);
  assert.match(compactHTML(VIEW, S({ compactLabels: false }), ctx), />Antigravity · Gemini</);
});

test('panel de bandeja: vacío, consultando, números monoespaciados y sin "hace"', () => {
  assert.match(trayHTML([], S({}), { ...ctx, fetchedAt: null }), /Consultando cuotas/);
  assert.match(trayHTML(VIEW, S({}), { ...ctx, fetching: true }), /tray-act flex flex-col items-center gap-1 py-2 spin/);
  assert.match(trayHTML(VIEW, S({ monoNums: true }), ctx), /<b class="tabular-nums shrink-0" style="font-family:'Cascadia Code'/);
  assert.doesNotMatch(trayHTML(VIEW, S({ showUpdated: false }), ctx), /hace 2 min/);
  assert.match(trayHTML(VIEW, S({}), ctx), /Sin actualizar: HTTP 429/);
});

test('el tema y la vista previa cambian el panel', () => {
  assert.match(widget({ theme: 'claro' }), /background:rgba\(249,249,251,0.84\)/);
  assert.match(widget({}), /backdrop-filter:blur\(24px\)/);
  assert.doesNotMatch(widget({ blur: false }), /backdrop-filter/);
  assert.match(widget({}), /box-shadow/);
  assert.doesNotMatch(widget({ shadow: false }), /box-shadow/);
  assert.doesNotMatch(widget({}, { ...ctx, native: true }), /backdrop-filter|box-shadow/);
});
