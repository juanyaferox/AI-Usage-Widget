// Ventana del widget de escritorio. Además es la que pinta el icono de la
// bandeja y lanza los avisos, porque existe siempre (aunque esté oculta).
import * as bridge from './bridge.js';
import { mountWindow } from './app.js';
import { widgetHTML, compactHTML, trayIconSvg } from './render.js';
import { nextAlerts, trayTooltip, parseList } from './core.js';
import { expandsOnDoubleClick, shouldAlert } from './interaction.js';

/* Cuotas ya avisadas; se recuerdan entre reinicios para no repetir el aviso en cada arranque. */
const NOTIFIED_KEY = 'aiusage-notified';

function loadNotified() {
  try { return parseList(localStorage.getItem(NOTIFIED_KEY)); } catch { return []; }
}

function saveNotified(keys) {
  try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify(keys)); } catch { /* sin almacenamiento */ }
}

let notified = loadNotified();
let lastTrayKey = '';

/* SVG -> píxeles RGBA con el canvas de WebView2. */
async function rasterize(svg, size) {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0, size, size);
  return Array.from(g.getImageData(0, 0, size, size).data);
}

async function paintTrayIcon(S, view) {
  const light = await bridge.taskbarLight();
  const size = Math.max(16, Math.round(16 * devicePixelRatio));
  const svg = trayIconSvg(S, view, light, size);
  const tooltip = trayTooltip(view, S.title);
  const key = svg + tooltip;
  if (key === lastTrayKey) return;
  lastTrayKey = key;
  await bridge.setTray(await rasterize(svg, size), size, size, tooltip);
}

async function sendAlerts(S, view) {
  const { alerts, notified: next } = nextAlerts(view, S, notified);
  notified = next;
  saveNotified(next);
  for (const a of alerts) await bridge.notify(a.title, a.body);
}

async function onChange({ S, usage }, why, view) {
  await paintTrayIcon(S, view).catch(e => bridge.logError('icono de bandeja', e));
  if (shouldAlert(why, usage)) await sendAlerts(S, view).catch(e => bridge.logError('aviso', e));
}

const setSetting = patch => bridge.updateSettings(patch);

const app = await mountWindow({
  paint: ({ S, view, ctx }) => (S.compact ? compactHTML(view, S, ctx) : widgetHTML(view, S, ctx)),
  kind: S => (S.compact ? 'compact' : 'widget'),
  actions: {
    refresh: () => bridge.refresh(),
    pin: ({ S }) => setSetting({ pinned: !S.pinned }),
    compact: () => setSetting({ compact: true }),
    expand: () => setSetting({ compact: false }),
    settings: () => bridge.openSettings(),
  },
  onChange,
});

document.getElementById('root').addEventListener('dblclick', e => {
  if (expandsOnDoubleClick(e, app.state.S)) setSetting({ compact: false });
});

await bridge.widgetReady();
