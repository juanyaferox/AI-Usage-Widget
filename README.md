# AI Usage

Widget de escritorio para Windows que muestra la cuota **restante** de las suscripciones de IA:

- **Claude** (credenciales de Claude Code en WSL): sesión de 5 h y semanal.
- **Antigravity** (`agy usage --json` en WSL): Gemini y Claude & ChatGPT (compartido), 5 h y semanal.

Vistas: widget flotante (arrastrable; fijado queda encima de otras ventanas y sin poder moverlo;
modo compacto tipo píldora con el origen de cada grupo debajo de sus anillos), icono en la bandeja
con panel desplegable y ventana de **Ajustes** con todas las opciones del configurador de diseño,
vista previa en vivo, importar/exportar JSON, arranque con Windows y avisos. Si sueltas el widget junto al borde derecho del monitor queda pegado
a él (el contenido visible toca el borde) y se mantiene ahí al cambiar de tamaño o reiniciar; si lo
arrastras lejos vuelve a quedar libre.

## Arquitectura

```
WSL                                    Windows (AIUsage.exe, Tauri v2)
fetcher/fetch_usage.py  ── stdin ──▶  core/ (usage-core, sin UI)
  snapshot JSON normalizado             fetcher.rs   wsl.exe -e bash -lc "exec python3 -", sin consola
                                        snapshot.rs  parseo, validación, datos "stale" si un proveedor falla
                                        store.rs     ajustes por parche (JSON Merge Patch, escritura atómica)
                                        placement.rs posición del panel de bandeja y del widget
                                        appearance, panel, launch, menu, window_state, usage_state:
                                                     decisiones de las ventanas nativas
                                      src-tauri/    pegamento: poller (2 min), comandos, ventanas, bandeja, DWM
                                      ui/           core.js, render.js, interaction.js, settings-view.js
                                                    (lógica pura con tests) + widget.js, tray.js,
                                                    settings.js, app.js, bridge.js (pegamento DOM)
```

- El script de Python va **embebido** en el `.exe` (`include_str!`) y se pasa por stdin, así que no
  hay que desplegar nada en WSL ni depender de rutas.
- El snapshot (`{fetched_at, providers:[{id,name,plan,error,stale,groups:[{id,name,buckets}]}]}`)
  es el contrato entre capas; `usage-core` no depende de Tauri para poder reutilizarlo en un futuro
  widget nativo de Windows 11.
- Un único escritor por dato: el poller escribe el estado de cuotas; los ajustes solo cambian vía
  `update_settings` (parches fusionados en Rust y difundidos a todas las ventanas).

### Glosario

| Término | Significado |
|---|---|
| provider | Suscripción consultada (Claude, Antigravity) |
| group | Cuotas que se consumen juntas (Gemini; Claude & ChatGPT; la única de Claude) |
| bucket | Ventana de cuota (`5h`, `weekly`) con el % restante y la hora de reinicio |
| stale | El proveedor falló en la última consulta; se muestran sus datos anteriores |

El fetcher ajusta las cuotas a lo que se puede consumir de verdad: si el semanal se pinta como 0 %
(redondeado), la ventana de 5 h también pasa a 0 %; y en Antigravity, un semanal que se pinta como
1 % también pasa a 0 % (el CLI redondea al alza y ya no queda cuota real).

En modo compacto cada grupo de cuotas lleva debajo de sus anillos una leyenda con su origen
(`Claude`, `Antigravity · Gemini`, `Antigravity · Claude & ChatGPT`) precedido de un punto de su
color, para distinguirlos aunque todas las cuotas estén al 0 %.

## Compilar y desplegar (desde WSL)

Requisitos: Rust con target `x86_64-pc-windows-msvc`, LLVM 18 en `~/.local/llvm18`
(`clang-cl` es un enlace a `clang`) y `cargo-xwin` en `~/.cargo/bin` (descarga el SDK de Windows la
primera vez).

```bash
scripts/deploy.sh            # compila, copia a %LOCALAPPDATA%\Programs\AIUsage\AIUsage.exe, crea el acceso directo en Inicio y lanza
scripts/deploy.sh --no-run   # compila, copia y crea el acceso directo en Inicio
```

La ruta de despliegue es estable porque la usa el arranque automático (`HKCU\...\Run`).

Para compilar y probar `src-tauri` también en Linux (WSL, Ubuntu 24.04) hacen falta las librerías de
sistema de Tauri:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev pkg-config
(cd src-tauri && cargo build && cargo test)
```

Opciones de línea de comandos (útiles para accesos directos): `AIUsage.exe --panel` abre el panel de
la bandeja y `AIUsage.exe --settings` los Ajustes. Una segunda instancia sin opciones muestra el widget.

## Pruebas

```bash
(cd core && cargo test)                                   # 45: snapshot, fetcher, almacén, geometría, decisiones de ventana
(cd ui && npm test)                                       # 80: lógica, plantillas, ajustes e interacción (node --test)
(cd fetcher && python3 -m unittest discover -s .)         # 31: fetcher de Python (solo stdlib)
(cd tools/icongen && cargo test)                          # 3: iconos
(cd src-tauri && cargo test)                              # 17: comandos por IPC, menú, eventos, poller y log (Linux)
node scripts/smoke-windows.mjs                            # humo en Windows real con la app desplegada
```

`src-tauri` es pegamento con Tauri: sus decisiones viven en `usage-core`. Sus tests montan la app con
el runtime simulado de Tauri (`tauri::test`) en una carpeta temporal y llaman a los comandos por IPC,
como la UI. Lo que el runtime simulado no puede observar (posición en monitores reales, DWM, panel de
la bandeja, siempre encima) lo comprueba `scripts/smoke-windows.mjs` sobre la app desplegada:
la relanza con depuración remota, inspecciona sus ventanas y la deja como estaba.

### Calidad (skill ub-mode)

Herramientas de Robert C. Martin en `~/.local/share/ub-tools` (lanzadores en `~/.local/bin`):

```bash
crapper core/src ui/js fetcher tools/icongen/src   # CRAP con cobertura real; todas <= 9
crapper src-tauri/src                               # lo no observable en el runtime simulado queda sin cubrir
mutator core/src ui/js fetcher tools/icongen/src    # mutación: 100 % de mutantes cubiertos eliminados
dryer core/src src-tauri/src fetcher                # duplicados (dryer no lee .js: copiar ui/js como .ts)
```

- Python mide cobertura con `fetcher/.venv` (`python3 -m venv fetcher/.venv && fetcher/.venv/bin/pip install coverage`).
- Las herramientas necesitan `tree-sitter-language-pack<2` en sus `.venv` (la 2.x cambió su API).
- Los resultados van a `.metrics/` y `target/` (ignorados en git).

Verificación en Windows con la app real: lanzarla con depuración remota de WebView2 y evaluar JS en
cada ventana desde WSL (requiere red WSL en modo *mirrored*):

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
Start-Process "$env:LOCALAPPDATA\Programs\AIUsage\AIUsage.exe"
```
```bash
node scripts/cdp.mjs widget "document.body.innerText"
```

## Ficheros en Windows

| Qué | Dónde |
|---|---|
| Ajustes | `%APPDATA%\dev.ferox.aiusage\settings.json` |
| Posición y visibilidad del widget | `%APPDATA%\dev.ferox.aiusage\window-state.json` |
| Log (errores de consulta y de la UI) | `%LOCALAPPDATA%\dev.ferox.aiusage\logs\aiusage.log` |
| Icono de los avisos | `%LOCALAPPDATA%\dev.ferox.aiusage\icon.png` (registrado en `HKCU\Software\Classes\AppUserModelId\dev.ferox.aiusage`) |

## Notas de Windows 11 (25H2)

- tao conserva `WS_CAPTION` en ventanas sin decoración y Windows les pinta un fondo de sistema gris
  opaco: se desactiva con `DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_NONE`.
- El `Effect::Blur` de Tauri (`ACCENT_ENABLE_BLURBEHIND`) sale negro; el desenfoque usa
  `ACCENT_ENABLE_ACRYLICBLURBEHIND` con un tinte de alfa mínimo, que sigue activo con la ventana sin foco.
- Con el acrílico activo, Windows recorta la ventana con esquinas de 0, 4 u 8 px; el panel adopta ese
  radio (sin acrílico se respeta el radio elegido, incluida la píldora compacta).
- Windows 11 coloca los iconos nuevos en el desbordamiento de la bandeja (`^`); arrástralo a la barra
  para tenerlo siempre visible.
- En Windows, crear una ventana nueva (`WebviewWindowBuilder::build`) desde un comando síncrono o un
  manejador de eventos en el hilo principal bloquea WebView2 (la ventana queda en blanco y no se
  puede cerrar); por eso `open_settings` es `async` y el menú de la bandeja / segunda instancia
  despachan en el runtime asíncrono.
