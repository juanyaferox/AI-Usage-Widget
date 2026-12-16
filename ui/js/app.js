// Fontanería común de las ventanas transparentes (widget y panel de bandeja):
// estado compartido, repintado, ajuste de tamaño, arrastre y acciones.
import * as bridge from './bridge.js';
import { normalizeSettings, buildView } from './core.js';
import { designedRadius, dwmRadius } from './render.js';

/**
 * Monta una ventana. `paint(state)` devuelve el HTML; `actions` atiende los
 * botones `data-action`; `onChange(state, why)` reacciona a datos o ajustes nuevos;
 * `kind(S)` dice qué panel muestra ('widget', 'compact' o 'tray') para recortar la ventana.
 */
export async function mountWindow({ paint, actions, kind, onChange = () => {} }) {
  const root = document.getElementById('root');
  const state = { S: normalizeSettings(await bridge.getSettings()), usage: await bridge.getUsage() };
  let lastSize = '';

  const view = () => buildView(state.usage.snapshot);
  const applyAppearance = () => bridge.applyAppearance(state.S, dwmRadius(designedRadius(state.S, kind(state.S))))
    .catch(e => bridge.logError('aspecto', e));
  const repaint = async () => {
    root.innerHTML = paint({ ...state, view: view(), ctx: ctx() });
    const panel = root.firstElementChild;
    if (!panel) return;
    const { width, height } = panel.getBoundingClientRect();
    const size = `${Math.ceil(width)}x${Math.ceil(height)}`;
    if (size !== lastSize) {
      lastSize = size;
      await bridge.fitWindow(Math.ceil(width), Math.ceil(height));
    }
  };
  const ctx = () => ({
    now: new Date(),
    fetchedAt: state.usage.snapshot?.fetched_at ?? null,
    fetching: state.usage.fetching,
    error: state.usage.error,
    native: bridge.inTauri,
  });

  root.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (btn && actions[btn.dataset.action]) actions[btn.dataset.action](state, e);
  });
  root.addEventListener('mousedown', e => {
    if (e.button === 0 && !e.target.closest('button') && e.target.closest('[data-drag]')) bridge.startDragging();
  });

  await bridge.onEvent('usage', async usage => {
    state.usage = usage;
    await repaint();
    onChange(state, 'usage', view());
  });
  await bridge.onEvent('settings', async raw => {
    state.S = normalizeSettings(raw);
    await applyAppearance();
    await repaint();
    onChange(state, 'settings', view());
  });
  // Mantiene al día "hace X min" y las cuentas atrás.
  setInterval(repaint, 30_000);

  await applyAppearance();
  await repaint();
  onChange(state, 'init', view());
  return { state, repaint };
}
