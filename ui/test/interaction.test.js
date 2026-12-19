// Decisiones de las ventanas (clics, arrastre, tamaño, avisos), probadas con
// objetos que imitan los eventos del DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings } from '../js/core.js';
import {
  runAction, dragIfHandle, expandsOnDoubleClick, makeFitter, paintContext, shouldAlert, errorMessage,
} from '../js/interaction.js';

/* Un nodo falso: `closest(sel)` devuelve el ancestro que casa, como en el DOM. */
function node(matches = {}) {
  return { closest: sel => matches[sel] ?? null };
}

test('un clic en un botón con data-action ejecuta esa acción', () => {
  const calls = [];
  const state = { S: 1 };
  const actions = { refresh: (s, e) => calls.push([s, e.kind]) };
  runAction({ kind: 'click', target: node({ '[data-action]': { dataset: { action: 'refresh' } } }) }, actions, state);
  assert.deepEqual(calls, [[state, 'click']]);
});

test('un clic fuera de un botón o en una acción desconocida no hace nada', () => {
  const actions = { refresh: () => assert.fail('no debía ejecutarse') };
  runAction({ target: node() }, actions, {});
  runAction({ target: node({ '[data-action]': { dataset: { action: 'otra' } } }) }, actions, {});
});

test('se arrastra con el botón izquierdo sobre el panel pero no sobre sus botones', () => {
  const drags = event => { let n = 0; dragIfHandle(event, () => { n += 1; }); return n; };
  const panel = { '[data-drag]': {} };
  assert.equal(drags({ button: 0, target: node(panel) }), 1);
  assert.equal(drags({ button: 2, target: node(panel) }), 0);
  assert.equal(drags({ button: 0, target: node({ ...panel, button: {} }) }), 0);
  assert.equal(drags({ button: 0, target: node() }), 0);
});

test('con el widget fijado en la pantalla no se arrastra', () => {
  const panel = { button: 0, target: node({ '[data-drag]': {} }) };
  const drags = pinned => { let n = 0; dragIfHandle(panel, () => { n += 1; }, pinned); return n; };
  assert.equal(drags(true), 0);
  assert.equal(drags(false), 1);
});

test('el doble clic expande la píldora compacta salvo sobre un botón', () => {
  const compact = normalizeSettings({ compact: true });
  assert.equal(expandsOnDoubleClick({ target: node() }, compact), true);
  assert.equal(expandsOnDoubleClick({ target: node({ button: {} }) }, compact), false);
  assert.equal(expandsOnDoubleClick({ target: node() }, normalizeSettings({})), false);
});

test('la ventana se ajusta al panel solo cuando cambia de tamaño', async () => {
  const sizes = [];
  const fit = makeFitter(async (w, h) => sizes.push([w, h]));
  const panel = (width, height) => ({ getBoundingClientRect: () => ({ width, height }) });
  await fit(panel(340, 612.2));
  await fit(panel(339.6, 612.1));
  await fit(null);
  await fit(panel(385.6, 67.6));
  assert.deepEqual(sizes, [[340, 613], [386, 68]]);
});

test('el contexto de pintado resume el estado de la consulta', () => {
  const now = new Date('2026-12-16T14:00:00Z');
  const usage = { snapshot: { fetched_at: 't' }, fetching: true, error: 'e' };
  assert.deepEqual(paintContext(usage, now, true), { now, fetchedAt: 't', fetching: true, error: 'e', native: true });
  assert.equal(paintContext({ snapshot: null, fetching: false, error: null }, now, false).fetchedAt, null);
});

test('los avisos se evalúan con datos nuevos y completos, no al cambiar ajustes', () => {
  const ready = { snapshot: {}, fetching: false };
  assert.equal(shouldAlert('usage', ready), true);
  assert.equal(shouldAlert('init', ready), true);
  assert.equal(shouldAlert('settings', ready), false);
  assert.equal(shouldAlert('usage', { snapshot: {}, fetching: true }), false);
  assert.equal(shouldAlert('usage', { snapshot: null, fetching: false }), false);
});

test('los errores se registran con su origen y la mejor descripción disponible', () => {
  const err = new Error('boom');
  assert.equal(errorMessage('aviso', err), `aviso: ${err.stack}`);
  assert.equal(errorMessage('x', { message: 'sin pila' }), 'x: sin pila');
  assert.equal(errorMessage('x', 'texto'), 'x: texto');
  assert.equal(errorMessage('x', undefined), 'x: undefined');
});
