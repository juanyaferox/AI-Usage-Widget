// Ventana del widget de escritorio. Además es la que pinta el icono de la
// bandeja y lanza los avisos, porque existe siempre (aunque esté oculta).
import * as bridge from './bridge.js';
import { mountWindow } from './app.js';
import { widgetHTML, compactHTML, iconMarkup } from './render.js';
import { hasCritical, nextAlerts, trayTooltip } from './core.js';

/* Cuotas ya avisadas; se recuerdan entre reinicios para no repetir el aviso en cada arranque. */
const NOTIFIED_KEY = 'aiusage-notified';
let notified = (() => {
  try { return JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '[]'); } catch { return []; }
})();
let lastTrayKey = '';

async function paintTrayIcon(S, view) {
  const light = await bridge.taskbarLight();
  const critical = S.trayBadge && hasCritical(view, S);
  const tooltip = trayTooltip(view) || S.title;
  const key = JSON.stringify([S.icon, S.colors, light, critical, tooltip, devicePixelRatio]);
  if (key === lastTrayKey) return;
  lastTrayKey = key;

  const size = Math.max(16, Math.round(16 * devicePixelRatio));
  const badge = critical
    ? `<circle cx="19" cy="5" r="4.2" fill="#EF4444" stroke="${light ? '#f3f3f3' : '#202020'}" stroke-width="1.4"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${iconMarkup(S, light)}${badge}</svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0, size, size);
  const rgba = Array.from(g.getImageData(0, 0, size, size).data);
  await bridge.setTray(rgba, size, size, tooltip);
}

async function sendAlerts(S, view) {
  const { alerts, notified: next } = nextAlerts(view, S, notified);
  notified = next;
  try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  for (const a of alerts) await bridge.notify(a.title, a.body);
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
  onChange: async ({ S, usage }, why, view) => {
    await paintTrayIcon(S, view).catch(e => bridge.logError('icono de bandeja', e));
    if (why !== 'settings' && usage.snapshot && !usage.fetching) await sendAlerts(S, view).catch(e => bridge.logError('aviso', e));
  },
});

document.getElementById('root').addEventListener('dblclick', e => {
  if (app.state.S.compact && !e.target.closest('button')) setSetting({ compact: false });
});

await bridge.widgetReady();
