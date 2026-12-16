# AI Usage

Widget de escritorio para Windows que muestra la cuota **restante** de las suscripciones de IA:

- **Claude** (credenciales de Claude Code en WSL): sesión de 5 h y semanal.
- **Antigravity** (`agy usage --json` en WSL): Gemini y Claude & ChatGPT (compartido), 5 h y semanal.

Vistas: widget flotante (arrastrable, fijable encima, modo compacto tipo píldora), icono en la
bandeja con panel desplegable y ventana de **Ajustes** con todas las opciones del configurador de
diseño, vista previa en vivo, importar/exportar JSON, arranque con Windows y avisos.

## Arquitectura

```
WSL                                    Windows (AIUsage.exe, Tauri v2)
fetcher/fetch_usage.py  ── stdin ──▶  core/ (usage-core, sin UI)
  snapshot JSON normalizado             fetcher.rs   wsl.exe -e bash -lc "exec python3 -", sin consola
                                        snapshot.rs  parseo, validación, datos "stale" si un proveedor falla
                                        store.rs     ajustes por parche (JSON Merge Patch, escritura atómica)
                                        placement.rs posición del panel de bandeja y del widget
                                      src-tauri/    poller (2 min), comandos, ventanas, bandeja, DWM
                                      ui/           core.js (lógica pura), render.js (plantillas),
                                                    widget.js, tray.js, settings.js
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

## Compilar y desplegar (desde WSL)

Requisitos: Rust con target `x86_64-pc-windows-msvc`, LLVM 18 en `~/.local/llvm18`
(`clang-cl` es un enlace a `clang`) y `cargo-xwin` en `~/.cargo/bin` (descarga el SDK de Windows la
primera vez).

```bash
scripts/deploy.sh            # compila, copia a %LOCALAPPDATA%\Programs\AIUsage\AIUsage.exe y lanza
scripts/deploy.sh --no-run   # compila y copia
```

La ruta de despliegue es estable porque la usa el arranque automático (`HKCU\...\Run`).

Opciones de línea de comandos (útiles para accesos directos): `AIUsage.exe --panel` abre el panel de
la bandeja y `AIUsage.exe --settings` los Ajustes. Una segunda instancia sin opciones muestra el widget.

## Pruebas

```bash
(cd core && cargo test)               # snapshot, fetcher, almacén, geometría
(cd ui && npm test)                   # lógica y plantillas (node --test, TZ=Europe/Madrid)
```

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
