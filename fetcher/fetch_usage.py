#!/usr/bin/env python3
"""AI Usage fetcher.

Runs inside WSL and prints a single normalized JSON snapshot on stdout:

{
  "fetched_at": "2026-12-16T11:40:00Z",
  "providers": [
    {"id": "claude", "name": "Claude", "plan": "pro", "error": null,
     "groups": [{"id": "claude", "name": null, "buckets": [
        {"id": "claude-5h", "window": "5h", "remaining": 97.9, "resets_at": "..."}]}]},
    ...
  ]
}

Data sources (read-only, same method used by T3 Code / Claude Code `/usage`):
  * Claude: OAuth credentials of Claude Code (~/.claude/.credentials.json) ->
            GET https://api.anthropic.com/api/oauth/usage
            The token is never refreshed or written back, so Claude Code is never disturbed.
  * Antigravity: `agy usage --json` (official CLI command).

Standard library only, so it works with any python3 without extra packages.
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
TIMEOUT = 20


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def clamp_pct(value):
    return max(0.0, min(100.0, round(float(value), 1)))


def shown_pct(value):
    """Entero que pinta el widget: redondeo hacia arriba en .5, como Math.round."""
    return int(float(value) + 0.5)


# Antigravity redondea su semanal al alza: cuando se pinta un 1 % ya no queda cuota.
ONE_IS_ZERO = {"antigravity"}


def zero_quotas(buckets, windows):
    """Deja a 0 % las cuotas de esas ventanas."""
    for bucket in buckets:
        if bucket["window"] in windows:
            bucket["remaining"] = 0.0


def apply_quota_rules(pid, groups):
    """Cuotas que se pueden consumir de verdad, no solo las que informa la fuente.

    - En Antigravity, un semanal que se pinta como 1 % pasa a 0 %.
    - Si el semanal se pinta como 0 %, la ventana de 5 h también pasa a 0 %.
    """
    for group in groups:
        buckets = group["buckets"]
        weekly = next((b for b in buckets if b["window"] == "weekly"), None)
        if weekly is None:
            continue
        shown = shown_pct(weekly["remaining"])
        if pid in ONE_IS_ZERO and shown == 1:
            shown = 0
        if shown == 0:
            zero_quotas(buckets, ("weekly", "5h"))
    return groups


def provider(pid, name, groups=None, error=None, plan=None):
    return {
        "id": pid,
        "name": name,
        "plan": plan,
        "error": error,
        "groups": apply_quota_rules(pid, groups or []),
    }


# --------------------------------------------------------------------------- Claude
def claude_credentials_path():
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    return os.path.join(base, ".credentials.json")


def load_oauth(path):
    """Credenciales OAuth de Claude Code, o (None, mensaje) si no se pueden leer."""
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh).get("claudeAiOauth") or {}, None
    except FileNotFoundError:
        return None, "No se encontraron credenciales de Claude Code en WSL. Inicia sesion con `claude`."
    except Exception as exc:  # noqa: BLE001
        return None, f"No se pudieron leer las credenciales: {exc}"


def session_error(oauth, now):
    if not oauth.get("accessToken"):
        return "Claude Code no tiene sesion iniciada. Ejecuta `claude` en WSL."
    expires_at = oauth.get("expiresAt")
    if expires_at and expires_at / 1000 < now:
        return "La sesion de Claude Code ha caducado. Abre `claude` en WSL para renovarla."
    return None


HTTP_MESSAGES = {
    401: "Claude rechazo el token. Abre `claude` en WSL para renovar la sesion.",
    403: "Claude rechazo el token. Abre `claude` en WSL para renovar la sesion.",
    429: "Claude limito las consultas temporalmente (429). Se reintentara.",
}


def request_usage(token):
    """GET de solo lectura al endpoint de uso. Devuelve (datos, None) o (None, mensaje)."""
    req = urllib.request.Request(CLAUDE_USAGE_URL, headers={
        "Authorization": f"Bearer {token}",
        "anthropic-beta": "oauth-2025-04-20",
        "Content-Type": "application/json",
        "User-Agent": "ai-usage-widget/0.1",
    })
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return json.loads(resp.read().decode("utf-8")), None
    except urllib.error.HTTPError as exc:
        return None, HTTP_MESSAGES.get(exc.code, f"Error HTTP {exc.code} al consultar Claude.")
    except Exception as exc:  # noqa: BLE001
        return None, f"Sin conexion con Claude: {exc}"


CLAUDE_WINDOWS = (("five_hour", "claude-5h", "5h"), ("seven_day", "claude-weekly", "weekly"))


def claude_bucket(entry, bid, window):
    entry = entry or {}
    used = entry.get("utilization_precise", entry.get("utilization"))
    if used is None:
        return None
    return {"id": bid, "window": window, "remaining": clamp_pct(100 - float(used)), "resets_at": entry.get("resets_at")}


def claude_buckets(data):
    buckets = (claude_bucket(data.get(key), bid, window) for key, bid, window in CLAUDE_WINDOWS)
    return [b for b in buckets if b]


def fetch_claude():
    oauth, error = load_oauth(claude_credentials_path())
    if error:
        return provider("claude", "Claude", error=error)
    plan = oauth.get("subscriptionType")
    error = session_error(oauth, time.time())
    if error:
        return provider("claude", "Claude", plan=plan, error=error)
    data, error = request_usage(oauth["accessToken"])
    if error:
        return provider("claude", "Claude", plan=plan, error=error)
    buckets = claude_buckets(data)
    if not buckets:
        return provider("claude", "Claude", plan=plan, error="Claude no devolvio datos de uso.")
    return provider("claude", "Claude", plan=plan, groups=[{"id": "claude", "name": None, "buckets": buckets}])


# --------------------------------------------------------------------------- Antigravity
GROUP_NAMES = {
    "gemini models": ("gemini", "Gemini"),
    "claude and gpt models": ("pool", "Claude & ChatGPT"),
}
WINDOW_ORDER = {"5h": 0, "weekly": 1}
SIGNED_OUT = "Antigravity no tiene sesion iniciada. Ejecuta `agy` en WSL para iniciarla."


def find_agy():
    found = shutil.which("agy")
    if found:
        return found
    fallback = os.path.expanduser("~/.local/bin/agy")
    return fallback if os.path.exists(fallback) else None


def run_agy(agy):
    """Salida de `agy usage --json`, o (None, mensaje) si no se pudo ejecutar."""
    if not agy:
        return None, "No se encontro el comando `agy` en WSL."
    try:
        return subprocess.run([agy, "usage", "--json"], capture_output=True, text=True, timeout=60), None
    except subprocess.TimeoutExpired:
        return None, "`agy usage` tardo demasiado en responder."


def text_error(stdout, stderr):
    """Primera línea de una respuesta que no es JSON, en un mensaje legible."""
    lines = (stdout or stderr or "").strip().splitlines()
    text = lines[0] if lines else "Respuesta vacia"
    return SIGNED_OUT if "sign in" in text.lower() else text[:200]


def group_identity(raw_name):
    name = (raw_name or "").strip()
    return GROUP_NAMES.get(name.lower(), (name.lower().replace(" ", "-") or "group", name))


def agy_bucket(raw, gid):
    frac = raw.get("remaining_fraction")
    if frac is None:
        return None
    return {
        "id": raw.get("id") or f"{gid}-{raw.get('window')}",
        "window": raw.get("window"),
        "remaining": clamp_pct(float(frac) * 100),
        "resets_at": raw.get("reset_time"),
    }


def agy_group(raw):
    gid, name = group_identity(raw.get("name"))
    buckets = [b for b in (agy_bucket(b, gid) for b in raw.get("buckets") or []) if b]
    buckets.sort(key=lambda b: WINDOW_ORDER.get(b["window"], 9))
    return {"id": gid, "name": name, "buckets": buckets} if buckets else None


def agy_groups(data):
    raw_groups = (((data.get("command") or {}).get("data") or {}).get("groups")) or []
    return [g for g in (agy_group(raw) for raw in raw_groups) if g]


def parse_agy(proc):
    """Grupos de cuota de la salida de agy, o (None, mensaje)."""
    out = (proc.stdout or "").strip()
    try:
        data = json.loads(out)
    except json.JSONDecodeError:
        return None, text_error(out, proc.stderr)
    groups = agy_groups(data)
    return (groups, None) if groups else (None, "Antigravity no devolvio datos de cuota.")


def fetch_antigravity():
    proc, error = run_agy(find_agy())
    groups, error = parse_agy(proc) if proc else (None, error)
    return provider("antigravity", "Antigravity", groups=groups, error=error)


def main():
    wanted = set(a for a in sys.argv[1:] if not a.startswith("-")) or {"claude", "antigravity"}
    providers = []
    if "claude" in wanted:
        providers.append(fetch_claude())
    if "antigravity" in wanted:
        providers.append(fetch_antigravity())
    json.dump({"fetched_at": now_iso(), "providers": providers}, sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
