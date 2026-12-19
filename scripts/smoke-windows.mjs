#!/usr/bin/env node
// Prueba de humo en Windows real (desde WSL): lo que el runtime simulado de
// Tauri no puede observar. Relanza AIUsage con depuración remota de WebView2,
// comprueba ventanas (posición, tamaño, panel, siempre visible, esquinas DWM,
// acrílico) y que el log no recibe errores; al final la deja como estaba.
//   node scripts/smoke-windows.mjs        (requiere la app ya desplegada)
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate, pages } from './cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PS = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
const ps = command => execFileSync(PS, ['-NoProfile', '-InputFormat', 'None', '-Command', command], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const winPath = linux => execFileSync('wslpath', ['-w', linux], { encoding: 'utf8' }).trim();
const linuxPath = win => execFileSync('wslpath', [win], { encoding: 'utf8' }).trim();

const APPDATA = linuxPath(ps('$env:APPDATA'));
const LOCALAPPDATA = linuxPath(ps('$env:LOCALAPPDATA'));
const EXE = join(LOCALAPPDATA, 'Programs/AIUsage/AIUsage.exe');
const STATE = join(APPDATA, 'dev.ferox.aiusage/window-state.json');
const LOG = join(LOCALAPPDATA, 'dev.ferox.aiusage/logs/aiusage.log');
const INSPECT = winPath(join(HERE, 'windows/inspect.ps1'));

const windows = () => JSON.parse(execFileSync(PS, ['-NoProfile', '-InputFormat', 'None', '-ExecutionPolicy', 'Bypass', '-File', INSPECT], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
const titled = (list, title) => list.filter(w => w.title === title);
const readJson = path => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});
const logLines = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n').filter(Boolean).length : 0);
const invokeOn = (page, cmd, args) => evaluate(page, `window.__TAURI__.core.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`);
const invoke = (cmd, args) => invokeOn('widget', cmd, args);
const second = flag => spawnSync(EXE, [flag], { timeout: 6000 });
const withTimeout = (promise, ms) => Promise.race([
  promise.then(() => true),
  sleep(ms).then(() => false),
]);
const closeSettings = () => ps(`
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class CloseSettingsWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
}
"@
[CloseSettingsWin]::EnumWindows({ param($h, $l)
  $sb = New-Object System.Text.StringBuilder 256
  [CloseSettingsWin]::GetWindowText($h, $sb, 256) | Out-Null
  if ($sb.ToString().StartsWith("Ajustes")) { [CloseSettingsWin]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
  return $true
}, [IntPtr]::Zero) | Out-Null
`);

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}
const skip = (name, why) => console.log(`OMIT  ${name} — ${why}`);

async function until(probe, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await probe()) return true; } catch { /* aún arrancando */ }
    await sleep(300);
  }
  return false;
}

function restart(debug) {
  ps('Get-Process AIUsage -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Milliseconds 500');
  const env = debug ? "$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'; " : '';
  ps(`${env}Start-Process '${winPath(EXE)}'`);
}

const saved = readJson(STATE);
const settingsBefore = readJson(join(APPDATA, 'dev.ferox.aiusage/settings.json'));
const logBefore = logLines();
restart(true);
check('arranca y carga el widget', await until(async () => (await pages()).some(p => p.url.endsWith('/widget.html'))
  && await evaluate('widget', "document.querySelector('.panel') !== null")));
await sleep(1500);

const [widget] = titled(windows(), 'AI Usage');
check('el widget es visible', Boolean(widget));
if (saved.x !== undefined && widget) {
  if (saved.dockedRight) {
    const edge = await evaluate('widget', "({ right: screenX + innerWidth, monitorRight: screen.availLeft + screen.availWidth })");
    check('vuelve pegado al borde derecho de su monitor', Math.abs(edge.right - edge.monitorRight) <= 1 && Math.abs(widget.y - saved.y) <= 1,
      `borde ${edge.right} de ${edge.monitorRight}, y ${widget.y} (guardada ${saved.y})`);
  } else {
    check('vuelve a su posición guardada', widget.x === saved.x && widget.y === saved.y, `${widget.x},${widget.y}`);
  }
}
const fitted = await evaluate('widget', "[Math.ceil(document.querySelector('.panel').getBoundingClientRect().width), innerWidth]");
check('la ventana se ajusta al panel', fitted[0] === fitted[1], `panel ${fitted[0]} px, ventana ${fitted[1]} px`);
check('esquinas redondeadas por DWM', widget?.corner === 2, `preferencia ${widget?.corner}`);
if (widget?.accent === -1) skip('acrílico según el ajuste', 'Windows no deja leer el acento de la ventana');
else check('acrílico según el ajuste', widget?.accent === (settingsBefore.blur === false ? 0 : 4), `acento ${widget?.accent}`);

second('--panel');
await sleep(1500);
const panel = titled(windows(), 'AI Usage').find(w => w.x !== widget?.x || w.y !== widget?.y);
check('--panel abre el panel encima de todo', panel?.topmost === true, panel ? `${panel.x},${panel.y} ${panel.w}x${panel.h}` : 'no aparece');
second('--panel');
await sleep(1200);
check('--panel otra vez lo cierra', titled(windows(), 'AI Usage').length === 1);

const settingsRendered = () => until(async () => (await pages()).some(p => p.url.endsWith('/settings.html'))
  && await evaluate('settings', "document.querySelectorAll('#controls details').length > 0 && document.querySelector('#pv-widget').innerHTML.length > 0"), 6000);

const openedFromWidget = await withTimeout(invoke('open_settings', {}), 4000);
check('el botón de Ajustes responde sin bloquearse', openedFromWidget);
check('Ajustes carga y pinta sus controles', openedFromWidget && await settingsRendered());
closeSettings();
const closedCleanly = await until(async () => !windows().some(w => w.title.startsWith('Ajustes')), 4000);
check('cerrar Ajustes solo cierra Ajustes y deja el widget vivo', closedCleanly && titled(windows(), 'AI Usage').length === 1);

if (closedCleanly) {
  const openedFromTray = await withTimeout(invokeOn('tray', 'open_settings', {}), 4000);
  check('Ajustes desde el panel de bandeja vuelve a abrir y pintar', openedFromTray && await settingsRendered());
  closeSettings();
  await until(async () => !windows().some(w => w.title.startsWith('Ajustes')), 4000);

  second('--settings');
  check('--settings abre y pinta los Ajustes', await settingsRendered());
  closeSettings();
  await until(async () => !windows().some(w => w.title.startsWith('Ajustes')), 4000);

  await invoke('update_settings', { patch: { pinned: true } });
  await sleep(800);
  check('fijar lo pone siempre visible', titled(windows(), 'AI Usage')[0]?.topmost === true);
  await invoke('update_settings', { patch: { pinned: Boolean(settingsBefore.pinned) } });
  await sleep(800);
  check('desfijar lo devuelve a su sitio', titled(windows(), 'AI Usage')[0]?.topmost === Boolean(settingsBefore.pinned));
} else {
  skip('comprobaciones tras cerrar Ajustes', 'la ventana de Ajustes quedó bloqueada');
}

check('el log no recibió errores', logLines() === logBefore, `${logLines() - logBefore} líneas nuevas`);

writeFileSync(STATE, JSON.stringify(saved, null, 2));
restart(false);
console.log(failures ? `\n${failures} comprobaciones fallidas` : '\nTodo correcto');
process.exit(failures ? 1 : 0);
