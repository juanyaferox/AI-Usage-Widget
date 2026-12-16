// Puente con el backend Tauri. Fuera de Tauri (vista previa en un navegador)
// usa un backend simulado con datos de ejemplo para poder revisar el diseño.
const T = window.__TAURI__;

const SAMPLE = {
  fetched_at: new Date(Date.now() - 60_000).toISOString(),
  providers: [
    { id: 'claude', name: 'Claude', plan: 'pro', error: null, stale: false, groups: [{ id: 'claude', name: null, buckets: [
      { id: 'claude-5h', window: '5h', remaining: 72, resets_at: new Date(Date.now() + 134 * 60_000).toISOString() },
      { id: 'claude-weekly', window: 'weekly', remaining: 58, resets_at: new Date(Date.now() + 117 * 3_600_000).toISOString() }] }] },
    { id: 'antigravity', name: 'Antigravity', plan: null, error: null, stale: false, groups: [
      { id: 'gemini', name: 'Gemini', buckets: [
        { id: 'gemini-5h', window: '5h', remaining: 100, resets_at: new Date(Date.now() + 300 * 60_000).toISOString() },
        { id: 'gemini-weekly', window: 'weekly', remaining: 10.3, resets_at: new Date(Date.now() + 103 * 3_600_000).toISOString() }] },
      { id: 'pool', name: 'Claude & ChatGPT', buckets: [
        { id: '3p-5h', window: '5h', remaining: 75.3, resets_at: new Date(Date.now() + 286 * 60_000).toISOString() },
        { id: '3p-weekly', window: 'weekly', remaining: 87.6, resets_at: new Date(Date.now() + 167 * 3_600_000).toISOString() }] }] },
  ],
};

function mockBackend() {
  const listeners = {};
  const emit = (ev, payload) => (listeners[ev] || []).forEach(cb => cb({ payload }));
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem('aiusage-settings') || '{}'); } catch { /* sin almacenamiento */ }
  const usage = { snapshot: SAMPLE, error: null, fetching: false };
  const merge = (a, b) => {
    for (const [k, v] of Object.entries(b)) {
      if (v === null) delete a[k];
      else if (typeof v === 'object' && !Array.isArray(v)) a[k] = merge(typeof a[k] === 'object' ? a[k] : {}, v);
      else a[k] = v;
    }
    return a;
  };
  const commands = {
    get_usage: () => usage,
    get_settings: () => settings,
    update_settings: ({ patch }) => {
      settings = merge(settings, patch);
      try { localStorage.setItem('aiusage-settings', JSON.stringify(settings)); } catch { /* sin almacenamiento */ }
      setTimeout(() => emit('settings', settings));
      return settings;
    },
    refresh_usage: () => { usage.fetching = true; emit('usage', usage); setTimeout(() => { usage.fetching = false; emit('usage', usage); }, 800); },
    get_autostart: () => false,
    set_autostart: ({ enabled }) => enabled,
    taskbar_light: () => false,
  };
  return {
    invoke: async (cmd, args) => (commands[cmd] ? commands[cmd](args || {}) : undefined),
    listen: async (ev, cb) => { (listeners[ev] ||= []).push(cb); return () => {}; },
    startDragging: async () => {},
  };
}

const api = T
  ? { invoke: T.core.invoke, listen: T.event.listen, startDragging: () => T.window.getCurrentWindow().startDragging() }
  : mockBackend();

export const inTauri = Boolean(T);

/** Deja constancia de un error en el log de la app (o en la consola fuera de Tauri). */
export function logError(where, err) {
  const message = `${where}: ${err?.stack || err?.message || err}`;
  console.error(message);
  if (T) T.core.invoke('log_ui', { message }).catch(() => {});
}
window.addEventListener('error', e => logError(location.pathname, e.error || e.message));
window.addEventListener('unhandledrejection', e => logError(location.pathname, e.reason));
export const invoke = (cmd, args) => api.invoke(cmd, args);
export const onEvent = (ev, cb) => api.listen(ev, e => cb(e.payload));
export const startDragging = () => api.startDragging();

export const getUsage = () => invoke('get_usage');
export const refresh = () => invoke('refresh_usage');
export const getSettings = () => invoke('get_settings');
export const updateSettings = patch => invoke('update_settings', { patch });
export const fitWindow = (width, height) => invoke('fit_window', { width, height });
/** `radius` ya es uno de los que recorta Windows (0, 4 u 8 px). */
export const applyAppearance = (S, radius) => invoke('apply_appearance', { blur: S.blur, shadow: S.shadow, radius, pinned: S.pinned });
export const setTray = (rgba, width, height, tooltip) => invoke('set_tray', { rgba, width, height, tooltip });
export const taskbarLight = () => invoke('taskbar_light');
export const notify = (title, body) => invoke('notify', { title, body });
export const getAutostart = () => invoke('get_autostart');
export const setAutostart = enabled => invoke('set_autostart', { enabled });
export const openSettings = () => invoke('open_settings');
export const toggleWidget = () => invoke('toggle_widget');
export const hideWindow = () => invoke('hide_window');
export const widgetReady = () => invoke('widget_ready');
export const quit = () => invoke('quit');
