// Fontanería común de las ventanas transparentes (widget y panel de bandeja):
// estado compartido, repintado, ajuste de tamaño, arrastre y acciones.
// Las decisiones viven en interaction.js; aquí solo se conectan con el DOM.
import * as bridge from './bridge.js';
import { normalizeSettings, buildView } from './core.js';
import { windowRadius } from './render.js';
import { runAction, dragIfHandle, makeFitter, paintContext } from './interaction.js';

/**
 * Monta una ventana. `paint(state)` devuelve el HTML; `actions` atiende los
 * botones `data-action`; `onChange(state, why, view)` reacciona a datos o ajustes
 * nuevos; `kind(S)` dice qué panel muestra ('widget', 'compact' o 'tray').
 */
export async function mountWindow({ paint, actions, kind, onChange }) {
  const root = document.getElementById('root');
  const state = { S: normalizeSettings(await bridge.getSettings()), usage: await bridge.getUsage() };
  const fit = makeFitter(bridge.fitWindow);
  const view = () => buildView(state.usage.snapshot);
  const applyAppearance = () => bridge.applyAppearance(state.S, windowRadius(state.S, kind(state.S)))
    .catch(e => bridge.logError('aspecto', e));
  const repaint = async () => {
    root.innerHTML = paint({ ...state, view: view(), ctx: paintContext(state.usage, new Date(), true) });
    await fit(root.firstElementChild);
  };
  const update = async (why, change) => {
    change();
    if (why === 'settings') await applyAppearance();
    await repaint();
    await onChange(state, why, view());
  };

  root.addEventListener('click', e => runAction(e, actions, state));
  root.addEventListener('mousedown', e => dragIfHandle(e, bridge.startDragging, state.S.pinned));
  await bridge.onEvent('usage', usage => update('usage', () => { state.usage = usage; }));
  await bridge.onEvent('settings', raw => update('settings', () => { state.S = normalizeSettings(raw); }));
  // Mantiene al día "hace X min" y las cuentas atrás.
  setInterval(repaint, 30_000);

  await applyAppearance();
  await update('init', () => {});
  return { state, repaint };
}
