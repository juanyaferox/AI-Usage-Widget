// Panel que se despliega al hacer clic en el icono de la bandeja.
import * as bridge from './bridge.js';
import { mountWindow } from './app.js';
import { trayHTML } from './render.js';

const app = await mountWindow({
  paint: ({ S, view, ctx }) => trayHTML(view, S, ctx),
  kind: () => 'tray',
  onChange: () => {},
  actions: {
    refresh: () => bridge.refresh(),
    widget: async () => { await bridge.toggleWidget(); await bridge.hideWindow(); },
    settings: async () => { await bridge.hideWindow(); await bridge.openSettings(); },
    quit: () => bridge.quit(),
  },
});

// Al abrirse, repinta para que "hace X min" y las cuentas atrás estén al día.
window.addEventListener('focus', () => app.repaint());
window.addEventListener('keydown', e => { if (e.key === 'Escape') bridge.hideWindow(); });
