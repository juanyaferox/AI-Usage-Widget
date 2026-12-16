// Medidas derivadas del diseño aprobado: tamaños de texto, grosores y anchos
// que se calculan a partir de los ajustes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, buildView, SPARK } from '../js/core.js';
import { widgetHTML, compactHTML, trayHTML, dwmRadius } from '../js/render.js';

const NOW = new Date('2026-12-16T14:00:00Z');
const SNAP = { fetched_at: '2026-12-16T13:58:00Z', providers: [
  { id: 'claude', name: 'Claude', error: 'HTTP 429', stale: true, groups: [{ id: 'claude', name: null, buckets: [
    { id: 'c5', window: '5h', remaining: 72, resets_at: '2026-12-16T16:14:00Z' },
    { id: 'cw', window: 'weekly', remaining: 25, resets_at: '2026-12-17T08:00:00Z' }] }] }] };
const VIEW = buildView(SNAP);
const ctx = { now: NOW, fetchedAt: SNAP.fetched_at, fetching: false, error: null };
const S = over => normalizeSettings(over);
const svgSizes = html => [...html.matchAll(/<svg width="(\d+(?:\.\d+)?)"/g)].map(m => Number(m[1]));

test('la chispa del icono tiene cuatro puntas con curvas al 18 % del radio', () => {
  assert.equal(SPARK(10, 20, 5), 'M10 15 Q10.9 19.1 15 20 Q10.9 20.9 10 25 Q9.1 20.9 5 20 Q9.1 19.1 10 15Z');
});

test('los textos secundarios son 1 y 2 px menores que las etiquetas', () => {
  const both = widgetHTML(VIEW, S({ reset: 'both', labelSize: 14 }), ctx);
  assert.match(both, /font-size:14px">Sesión 5 h/);
  assert.match(both, /font-size:13px"><svg class="ico ico-sm"/);
  assert.match(both, /font-size:12px;opacity:.8">hoy 17:14/);
  assert.match(both, /font-size:13px" title="HTTP 429"/);
  const rows = widgetHTML(VIEW, S({ layout: 'rows', labelSize: 14 }), ctx);
  assert.match(rows, /font-size:13px">Sesión 5 h/);
  assert.match(rows, /font-size:12px">en 2 h 14 min/);
});

test('el reinicio va centrado en tarjetas verticales y alineado a la izquierda en horizontales', () => {
  const vertical = widgetHTML(VIEW, S({ reset: 'both' }), ctx);
  assert.match(vertical, /justify-center gap-1/);
  assert.match(vertical, /w-full truncate text-center/);
  const horizontal = widgetHTML(VIEW, S({ reset: 'both', cellOrient: 'horizontal' }), ctx);
  assert.match(horizontal, /justify-start gap-1/);
  assert.doesNotMatch(horizontal, /text-center/);
});

test('tamaño de los anillos en cuadrícula, mosaico y filas', () => {
  assert.deepEqual(svgSizes(widgetHTML(VIEW, S({ ringSize: 70 }), ctx)).filter(n => n > 20), [70, 70]);
  assert.deepEqual(svgSizes(widgetHTML(VIEW, S({ layout: 'mosaic3', ringSize: 96, width: 340, gap: 8 }), ctx)).filter(n => n > 20), [81, 81]);
  assert.deepEqual(svgSizes(widgetHTML(VIEW, S({ layout: 'mosaic3', ringSize: 60 }), ctx)).filter(n => n > 20), [60, 60]);
  assert.deepEqual(svgSizes(widgetHTML(VIEW, S({ layout: 'rows', ringSize: 96 }), ctx)).filter(n => n > 20), [52, 52]);
});

test('los botones de la cabecera solo se resaltan cuando están activos', () => {
  const html = widgetHTML(VIEW, S({}), { ...ctx, fetching: true });
  for (const action of ['refresh', 'compact', 'settings']) {
    assert.match(html, new RegExp(`data-action="${action}" title="[^"]+" style="color:#9a9aa8"`), action);
  }
  assert.match(widgetHTML(VIEW, S({ pinned: true }), ctx), /data-action="pin" title="Dejar de fijar" style="color:#f2f2f5;background:/);
});

test('píldora compacta: ancho de cada cuota y grosor del anillo', () => {
  const html = compactHTML(VIEW, S({ compactSize: 36 }), ctx);
  assert.match(html, /style="width:44px"/);
  assert.match(html, /stroke-width="4"/);
  assert.match(compactHTML(VIEW, S({ compactSize: 26 }), ctx), /stroke-width="3"/);
});

test('panel de bandeja: grosor de anillos y giro solo en "Actualizar" mientras consulta', () => {
  assert.match(trayHTML(VIEW, S({ trayRingSize: 30 }), ctx), /stroke-width="4"/);
  assert.match(trayHTML(VIEW, S({ trayRingSize: 22 }), ctx), /stroke-width="3"/);
  const busy = trayHTML(VIEW, S({}), { ...ctx, fetching: true });
  assert.match(busy, /py-2 spin" data-action="refresh"/);
  assert.match(busy, /py-2 " data-action="widget"/);
  assert.doesNotMatch(trayHTML(VIEW, S({}), ctx), /spin/);
});

test('radios que recorta Windows', () => {
  assert.deepEqual([0, 1, 6, 7, 28].map(dwmRadius), [0, 4, 4, 8, 8]);
});
