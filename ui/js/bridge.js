// Puente con el backend Tauri (window.__TAURI__ lo inyecta withGlobalTauri).
import { errorMessage } from './interaction.js';

const T = window.__TAURI__;

export const invoke = (cmd, args) => T.core.invoke(cmd, args);
export const onEvent = (ev, cb) => T.event.listen(ev, e => cb(e.payload));
export const startDragging = () => T.window.getCurrentWindow().startDragging();

/** Deja constancia de un error en el log de la app (en release no hay devtools). */
export function logError(where, err) {
  const message = errorMessage(where, err);
  console.error(message);
  invoke('log_ui', { message }).catch(() => {});
}
window.addEventListener('error', e => logError(location.pathname, e.error ?? e.message));
window.addEventListener('unhandledrejection', e => logError(location.pathname, e.reason));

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
