#!/usr/bin/env node
// Evalúa JavaScript en una ventana de AIUsage lanzada con depuración remota:
//   $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
// Uso: node scripts/cdp.mjs <widget|tray|settings> "<expresión JS>"
// También se importa desde smoke-windows.mjs.
import { pathToFileURL } from 'node:url';

const PORT = process.env.CDP_PORT || 9333;

export async function pages() {
  return (await fetch(`http://localhost:${PORT}/json`)).json();
}

/** Evalúa `expr` (puede devolver una promesa) en la página `<page>.html` y devuelve su valor. */
export async function evaluate(page, expr) {
  const target = (await pages()).find(t => t.type === 'page' && t.url.endsWith(`/${page}.html`));
  if (!target) throw new Error(`sin página ${page}`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  const reply = new Promise(ok => { ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === 1) ok(m.result); }; });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true } }));
  const result = await reply;
  ws.close();
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [page, expr] = process.argv.slice(2);
  try {
    const v = await evaluate(page, expr);
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
