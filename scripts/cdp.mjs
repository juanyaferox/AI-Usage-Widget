#!/usr/bin/env node
// Evalúa JavaScript en una ventana de AIUsage lanzada con depuración remota:
//   $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
// Uso: node scripts/cdp.mjs <widget|tray|settings> "<expresión JS>"
const [page, expr] = process.argv.slice(2);
const port = process.env.CDP_PORT || 9333;
const targets = await (await fetch(`http://localhost:${port}/json`)).json();
const target = targets.find(t => t.type === 'page' && t.url.endsWith(`/${page}.html`));
if (!target) { console.error(`sin página ${page}: ${targets.map(t => t.url).join(', ')}`); process.exit(2); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id !== 1) return;
  const r = msg.result;
  if (r.exceptionDetails) { console.error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails)); process.exit(1); }
  const v = r.result.value;
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));
  ws.close();
};
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true } }));
