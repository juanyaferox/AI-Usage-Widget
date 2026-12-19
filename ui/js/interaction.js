// Decisiones de las ventanas sin tocar el DOM real: reciben eventos (o algo con
// `target.closest`) y funciones a las que llamar, así se prueban con node --test.

/** Ejecuta la acción del botón `data-action` pulsado, si existe. */
export function runAction(event, actions, state) {
  const button = event.target.closest('[data-action]');
  const action = button && actions[button.dataset.action];
  if (action) action(state, event);
}

/** Botón izquierdo sobre el panel (no sobre sus botones) arrastra la ventana, salvo si está fijada. */
export function dragIfHandle(event, startDragging, pinned = false) {
  const onHandle = !pinned && !event.target.closest('button') && event.target.closest('[data-drag]');
  if (event.button === 0 && onHandle) startDragging();
}

export const expandsOnDoubleClick = (event, S) => S.compact && !event.target.closest('button');

/** Ajusta la ventana al panel pintado, solo cuando cambia su tamaño en px enteros. */
export function makeFitter(fitWindow) {
  let last = '';
  return async panel => {
    const rect = panel?.getBoundingClientRect();
    const size = rect && [Math.ceil(rect.width), Math.ceil(rect.height)];
    if (!size || size.join('x') === last) return;
    last = size.join('x');
    await fitWindow(...size);
  };
}

export const paintContext = (usage, now, native) => ({
  now,
  fetchedAt: usage.snapshot?.fetched_at || null,
  fetching: usage.fetching,
  error: usage.error,
  native,
});

/** Los avisos se evalúan con datos completos, nunca por un simple cambio de ajustes. */
export const shouldAlert = (why, usage) => why !== 'settings' && Boolean(usage.snapshot) && !usage.fetching;

export const errorMessage = (where, err) => `${where}: ${err?.stack || err?.message || err}`;
