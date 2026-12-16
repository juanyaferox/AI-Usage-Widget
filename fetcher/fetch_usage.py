#!/usr/bin/env python3
"""AI Usage fetcher.

Runs inside WSL and prints a single normalized JSON snapshot on stdout:

{
  "fetched_at": "2026-12-16T11:40:00Z",
  "providers": [
    {"id": "claude", "name": "Claude", "plan": "pro", "status": "ok", "error": null,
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


def provider(pid, name, groups=None, error=None, plan=None):
    return {
        "id": pid,
        "name": name,
        "plan": plan,
        "status": "error" if error else "ok",
        "error": error,
        "groups": groups or [],
    }


# --------------------------------------------------------------------------- Claude
def claude_credentials_path():
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    return os.path.join(base, ".credentials.json")


def fetch_claude():
    path = claude_credentials_path()
    try:
        with open(path, encoding="utf-8") as fh:
            oauth = json.load(fh).get("claudeAiOauth") or {}
    except FileNotFoundError:
        return provider("claude", "Claude", error="No se encontraron credenciales de Claude Code en WSL. Inicia sesion con `claude`.")
    except Exception as exc:  # noqa: BLE001
        return provider("claude", "Claude", error=f"No se pudieron leer las credenciales: {exc}")

    token = oauth.get("accessToken")
    plan = oauth.get("subscriptionType")
    if not token:
        return provider("claude", "Claude", plan=plan, error="Claude Code no tiene sesion iniciada. Ejecuta `claude` en WSL.")

    expires_at = oauth.get("expiresAt")
    if expires_at and expires_at / 1000 < time.time():
        return provider("claude", "Claude", plan=plan,
                        error="La sesion de Claude Code ha caducado. Abre `claude` en WSL para renovarla.")

    req = urllib.request.Request(CLAUDE_USAGE_URL, headers={
        "Authorization": f"Bearer {token}",
        "anthropic-beta": "oauth-2025-04-20",
        "Content-Type": "application/json",
        "User-Agent": "ai-usage-widget/0.1",
    })
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            msg = "Claude rechazo el token. Abre `claude` en WSL para renovar la sesion."
        elif exc.code == 429:
            msg = "Claude limito las consultas temporalmente (429). Se reintentara."
        else:
            msg = f"Error HTTP {exc.code} al consultar Claude."
        return provider("claude", "Claude", plan=plan, error=msg)
    except Exception as exc:  # noqa: BLE001
        return provider("claude", "Claude", plan=plan, error=f"Sin conexion con Claude: {exc}")

    buckets = []
    for key, bid, window in (("five_hour", "claude-5h", "5h"), ("seven_day", "claude-weekly", "weekly")):
        entry = data.get(key)
        if not entry:
            continue
        used = entry.get("utilization_precise", entry.get("utilization"))
        if used is None:
            continue
        buckets.append({
            "id": bid,
            "window": window,
            "remaining": clamp_pct(100 - float(used)),
            "resets_at": entry.get("resets_at"),
        })
    if not buckets:
        return provider("claude", "Claude", plan=plan, error="Claude no devolvio datos de uso.")
    return provider("claude", "Claude", plan=plan, groups=[{"id": "claude", "name": None, "buckets": buckets}])


# --------------------------------------------------------------------------- Antigravity
GROUP_NAMES = {
    "gemini models": ("gemini", "Gemini"),
    "claude and gpt models": ("pool", "Claude & ChatGPT"),
}


def find_agy():
    found = shutil.which("agy")
    if found:
        return found
    fallback = os.path.expanduser("~/.local/bin/agy")
    return fallback if os.path.exists(fallback) else None


def fetch_antigravity():
    agy = find_agy()
    if not agy:
        return provider("antigravity", "Antigravity", error="No se encontro el comando `agy` en WSL.")
    try:
        proc = subprocess.run([agy, "usage", "--json"], capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired:
        return provider("antigravity", "Antigravity", error="`agy usage` tardo demasiado en responder.")
    out = (proc.stdout or "").strip()
    try:
        data = json.loads(out)
    except json.JSONDecodeError:
        msg = (out or proc.stderr or "").strip().splitlines()
        text = msg[0] if msg else "Respuesta vacia"
        if "sign in" in text.lower():
            text = "Antigravity no tiene sesion iniciada. Ejecuta `agy` en WSL para iniciarla."
        return provider("antigravity", "Antigravity", error=text[:200])

    groups_raw = (((data.get("command") or {}).get("data") or {}).get("groups")) or []
    groups = []
    for g in groups_raw:
        raw_name = (g.get("name") or "").strip()
        gid, gname = GROUP_NAMES.get(raw_name.lower(), (raw_name.lower().replace(" ", "-") or "group", raw_name))
        buckets = []
        for b in g.get("buckets") or []:
            frac = b.get("remaining_fraction")
            if frac is None:
                continue
            buckets.append({
                "id": b.get("id") or f"{gid}-{b.get('window')}",
                "window": b.get("window"),
                "remaining": clamp_pct(float(frac) * 100),
                "resets_at": b.get("reset_time"),
            })
        order = {"5h": 0, "weekly": 1}
        buckets.sort(key=lambda x: order.get(x["window"], 9))
        if buckets:
            groups.append({"id": gid, "name": gname, "buckets": buckets})

    if not groups:
        return provider("antigravity", "Antigravity", error="Antigravity no devolvio datos de cuota.")
    return provider("antigravity", "Antigravity", groups=groups)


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
