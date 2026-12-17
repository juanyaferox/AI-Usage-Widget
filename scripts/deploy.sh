#!/usr/bin/env bash
# Compila AIUsage.exe para Windows desde WSL, lo copia a una ruta estable de
# Windows (la que usa el arranque automático) y lo vuelve a lanzar.
#   scripts/deploy.sh            compila, copia y arranca
#   scripts/deploy.sh --no-run   compila y copia
set -euo pipefail
cd "$(dirname "$0")/../src-tauri"
export LD_LIBRARY_PATH=${LD_LIBRARY_PATH:-}
source "$HOME/.local/llvm18/env.sh"

# Carpeta de usuario de Windows (/mnt/c/Users/<usuario>), salvo que se indique WIN_USER_DIR.
WIN_USER_DIR=${WIN_USER_DIR:-$(wslpath "$(cd /mnt/c && cmd.exe /c 'echo %USERPROFILE%' </dev/null 2>/dev/null | tr -d '\r')")}
DEST="$WIN_USER_DIR/AppData/Local/Programs/AIUsage"
PS=/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe
ps() { "$PS" -NoProfile -InputFormat None -Command "$1" </dev/null; }

cargo xwin build --release --target x86_64-pc-windows-msvc
ps "Get-Process AIUsage -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Milliseconds 500"
mkdir -p "$DEST"
cp target/x86_64-pc-windows-msvc/release/ai-usage-widget.exe "$DEST/AIUsage.exe"
ps '
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\AI Usage.lnk")
  $s.TargetPath = "$env:LOCALAPPDATA\Programs\AIUsage\AIUsage.exe"
  $s.WorkingDirectory = "$env:LOCALAPPDATA\Programs\AIUsage"
  $s.Save()
'
echo "desplegado en $DEST/AIUsage.exe"
if [[ "${1:-}" != "--no-run" ]]; then
  ps 'Start-Process "$env:LOCALAPPDATA\Programs\AIUsage\AIUsage.exe"'
  echo "lanzado"
fi
