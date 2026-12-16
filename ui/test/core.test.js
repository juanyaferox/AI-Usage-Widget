import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS, PALETTES, normalizeSettings, buildView, fmtRel, fmtAbs, fmtAgo,
  colorFor, nextAlerts, trayTooltip, hasCritical,
} from '../js/core.js';

// Martes 16/12/2026 15:00 en Madrid (UTC+1).
const NOW = new Date('2026-12-16T14:00:00Z');

const SNAPSHOT = {
  fetched_at: '2026-12-16T13:59:00Z',
  providers: [
    { id: 'claude', name: 'Claude', plan: 'pro', error: null, stale: false, groups: [
      { id: 'claude', name: null, buckets: [
        { id: 'claude-5h', window: '5h', remaining: 95.3, resets_at: '2026-12-16T16:14:00+00:00' },
        { id: 'claude-weekly', window: 'weekly', remaining: 28.5, resets_at: '2026-12-18T03:00:00+00:00' }] }] },
    { id: 'antigravity', name: 'Antigravity', plan: null, error: null, stale: false, groups: [
      { id: 'gemini', name: 'Gemini', buckets: [
        { id: 'gemini-5h', window: '5h', remaining: 99, resets_at: '2026-12-16T19:22:16Z' },
        { id: 'gemini-weekly', window: 'weekly', remaining: 9.3, resets_at: '2026-12-20T18:40:49Z' }] },
      { id: 'pool', name: 'Claude & ChatGPT', buckets: [
        { id: '3p-5h', window: '5h', remaining: 0, resets_at: '2026-12-16T16:07:02Z' },
        { id: '3p-weekly', window: 'weekly', remaining: 50, resets_at: '2026-12-23T11:07:02Z' }] }] },
  ],
};

test('el modelo de vista sigue el diseño: Claude, Gemini y el pool compartido', () => {
  const view = buildView(SNAPSHOT);
  assert.deepEqual(view.map(s => [s.g, s.sub, s.colorKey]), [
    ['Claude', null, 'claude'],
    ['Antigravity', 'Gemini', 'gemini'],
    ['Antigravity', 'Claude & ChatGPT', 'pool'],
  ]);
  assert.deepEqual(view[0].items.map(i => [i.label, i.mini, i.short, i.pct]), [
    ['Sesión 5 h', '5 h', 'Claude', 95.3], ['Semanal', 'Sem.', 'Claude', 28.5]]);
  assert.deepEqual(view[2].items.map(i => [i.label, i.short]), [['5 h', 'Cl & GPT'], ['Semanal', 'Cl & GPT']]);
});

test('un proveedor con error y sin datos aparece como sección con el mensaje', () => {
  const snap = { fetched_at: 'x', providers: [{ id: 'claude', name: 'Claude', error: 'Token caducado', groups: [] }] };
  const [section] = buildView(snap);
  assert.equal(section.g, 'Claude');
  assert.equal(section.error, 'Token caducado');
  assert.deepEqual(section.items, []);
});

test('sin snapshot no hay secciones', () => {
  assert.deepEqual(buildView(null), []);
});

test('el reinicio relativo usa días, horas o minutos', () => {
  assert.equal(fmtRel(new Date('2026-12-16T16:14:00Z'), NOW), 'en 2 h 14 min');
  assert.equal(fmtRel(new Date('2026-12-20T18:40:49Z'), NOW), 'en 4 d 4 h');
  assert.equal(fmtRel(new Date('2026-12-16T14:09:30Z'), NOW), 'en 9 min');
  assert.equal(fmtRel(new Date('2026-12-16T13:00:00Z'), NOW), 'ahora');
  assert.equal(fmtRel(null, NOW), '');
});

test('el reinicio absoluto dice hoy, mañana o el día de la semana', () => {
  assert.equal(fmtAbs(new Date('2026-12-16T16:14:00Z'), NOW), 'hoy 17:14');
  assert.equal(fmtAbs(new Date('2026-12-17T08:00:00Z'), NOW), 'mañana 09:00');
  assert.equal(fmtAbs(new Date('2026-12-21T08:00:00Z'), NOW), 'lun 21, 09:00');
});

test('"hace" cuenta desde la última consulta', () => {
  assert.equal(fmtAgo('2026-12-16T13:59:40Z', NOW), 'ahora');
  assert.equal(fmtAgo('2026-12-16T13:58:00Z', NOW), 'hace 2 min');
  assert.equal(fmtAgo('2026-12-16T11:00:00Z', NOW), 'hace 3 h');
  assert.equal(fmtAgo(null, NOW), '');
});

test('el color cambia al bajar de los umbrales', () => {
  const S = normalizeSettings({});
  assert.equal(colorFor(50, '#123456', S), '#123456');
  assert.equal(colorFor(20, '#123456', S), S.warnColor);
  assert.equal(colorFor(5, '#123456', S), S.critColor);
  assert.equal(colorFor(5, '#123456', { ...S, thresholds: false }), '#123456');
});

test('los ajustes guardados se completan con los valores por defecto', () => {
  const S = normalizeSettings({ theme: 'claro', colors: { claude: '#000000' }, desconocido: 1 });
  assert.equal(S.theme, 'claro');
  assert.equal(S.colors.claude, '#000000');
  assert.equal(S.colors.gemini, PALETTES.marca.gemini);
  assert.equal(S.width, DEFAULTS.width);
  assert.equal('desconocido' in S, false);
});

test('los valores fuera de catálogo vuelven al valor por defecto', () => {
  const S = normalizeSettings({ theme: 'inventado', icon: 'Z', crit: 'mucho' });
  assert.equal(S.theme, DEFAULTS.theme);
  assert.equal(S.icon, DEFAULTS.icon);
  assert.equal(S.crit, DEFAULTS.crit);
});

test('avisa una sola vez por cuota crítica y se rearma al recuperarse', () => {
  const S = normalizeSettings({});
  const first = nextAlerts(buildView(SNAPSHOT), S, []);
  assert.deepEqual(first.alerts.map(a => a.key), ['gemini-weekly', '3p-5h']);
  assert.match(first.alerts[1].title, /Claude & ChatGPT/);
  assert.match(first.alerts[1].body, /0 %/);

  const again = nextAlerts(buildView(SNAPSHOT), S, first.notified);
  assert.deepEqual(again.alerts, []);

  const recovered = structuredClone(SNAPSHOT);
  recovered.providers[1].groups[1].buckets[0].remaining = 80;
  const after = nextAlerts(buildView(recovered), S, again.notified);
  assert.deepEqual(after.notified, ['gemini-weekly']);
});

test('sin notificaciones activadas no hay avisos', () => {
  const S = normalizeSettings({ notifications: false });
  assert.deepEqual(nextAlerts(buildView(SNAPSHOT), S, []).alerts, []);
});

test('el tooltip de la bandeja resume todas las cuotas en menos de 128 caracteres', () => {
  const tip = trayTooltip(buildView(SNAPSHOT));
  assert.equal(tip, 'Claude 5 h 95 % · Sem. 29 %\nGemini 5 h 99 % · Sem. 9 %\nCl & GPT 5 h 0 % · Sem. 50 %');
  assert.ok(tip.length < 128);
});

test('hay cuota crítica si alguna baja del umbral', () => {
  const S = normalizeSettings({});
  assert.equal(hasCritical(buildView(SNAPSHOT), S), true);
  assert.equal(hasCritical(buildView(SNAPSHOT), { ...S, crit: 0 }), false);
});
