"""Comportamiento del fetcher tal como lo ve el widget: el snapshot que imprime."""
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

# absolute() y no resolve(): mutator enlaza los tests y el módulo mutado es una copia junto a ellos.
sys.path.insert(0, str(Path(__file__).absolute().parents[1]))
import fetch_usage  # noqa: E402

AGY_OK = {
    "status": "SUCCESS",
    "command": {"name": "usage", "data": {"groups": [
        {"name": "Gemini Models", "buckets": [
            {"id": "gemini-weekly", "window": "weekly", "remaining_fraction": 0.10217876, "reset_time": "2026-12-20T18:40:49Z"},
            {"id": "gemini-5h", "window": "5h", "remaining_fraction": 1.0, "reset_time": "2026-12-16T19:22:16Z"}]},
        {"name": "Claude and GPT Models", "buckets": [
            {"id": "3p-5h", "window": "5h", "remaining_fraction": 0.0, "reset_time": "2026-12-16T16:07:02Z"},
            {"window": "weekly", "remaining_fraction": 1.2},
            {"id": "sin-dato", "window": "weekly"}]},
        {"name": "Experimental Models", "buckets": [{"window": "5h", "remaining_fraction": 0.5}]},
        {"name": "Vacío", "buckets": []}]}},
}

CLAUDE_OK = {
    "five_hour": {"utilization": 4.0, "utilization_precise": 4.7, "resets_at": "2026-12-16T16:20:00+00:00"},
    "seven_day": {"utilization": 71.5, "resets_at": "2026-12-18T03:00:00+00:00"},
    "seven_day_opus": None,
}


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def http_error(code):
    return urllib.error.HTTPError(fetch_usage.CLAUDE_USAGE_URL, code, "x", {}, None)


class ClaudeTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        env = mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": self.dir.name})
        env.start()
        self.addCleanup(env.stop)
        self.creds = Path(self.dir.name) / ".credentials.json"

    def write_creds(self, oauth):
        self.creds.write_text(json.dumps({"claudeAiOauth": oauth}), encoding="utf-8")

    def valid_creds(self):
        self.write_creds({"accessToken": "tok", "subscriptionType": "pro", "expiresAt": (time.time() + 3600) * 1000})

    def fetch_with(self, response=None, error=None):
        def urlopen(req, timeout):
            self.request = req
            if error:
                raise error
            return FakeResponse(json.dumps(response).encode())
        with mock.patch.object(fetch_usage.urllib.request, "urlopen", urlopen):
            return fetch_usage.fetch_claude()

    def test_missing_credentials(self):
        p = fetch_usage.fetch_claude()
        self.assertIn("No se encontraron credenciales", p["error"])
        self.assertEqual(p["groups"], [])

    def test_unreadable_credentials(self):
        self.creds.write_text("{ roto", encoding="utf-8")
        self.assertIn("No se pudieron leer las credenciales", fetch_usage.fetch_claude()["error"])

    def test_without_token(self):
        self.write_creds({"subscriptionType": "max"})
        p = fetch_usage.fetch_claude()
        self.assertIn("no tiene sesion", p["error"])
        self.assertEqual(p["plan"], "max")

    def test_expired_session(self):
        self.write_creds({"accessToken": "tok", "expiresAt": (time.time() - 60) * 1000})
        self.assertIn("caducado", fetch_usage.fetch_claude()["error"])

    def test_session_is_valid_until_its_exact_expiry(self):
        self.write_creds({"accessToken": "tok", "expiresAt": 1_700_000_000_000})
        with mock.patch.object(fetch_usage.time, "time", return_value=1_700_000_000.0):
            p = self.fetch_with(CLAUDE_OK)
        self.assertIsNone(p["error"])

    def test_reads_usage_read_only_and_converts_to_remaining(self):
        self.valid_creds()
        before = self.creds.read_bytes()
        p = self.fetch_with(CLAUDE_OK)
        self.assertIsNone(p["error"])
        self.assertEqual(p["plan"], "pro")
        self.assertEqual(p["groups"], [{"id": "claude", "name": None, "buckets": [
            {"id": "claude-5h", "window": "5h", "remaining": 95.3, "resets_at": "2026-12-16T16:20:00+00:00"},
            {"id": "claude-weekly", "window": "weekly", "remaining": 28.5, "resets_at": "2026-12-18T03:00:00+00:00"}]}])
        self.assertEqual(self.request.get_method(), "GET")
        self.assertEqual(self.request.get_header("Authorization"), "Bearer tok")
        self.assertEqual(self.request.get_header("Anthropic-beta"), "oauth-2025-04-20")
        self.assertEqual(self.creds.read_bytes(), before, "nunca se reescriben las credenciales")

    def test_usage_without_usable_windows(self):
        self.valid_creds()
        p = self.fetch_with({"five_hour": {"resets_at": "x"}, "seven_day": None})
        self.assertIn("no devolvio datos de uso", p["error"])

    def test_weekly_exhausted_zeroes_the_five_hour_quota(self):
        self.valid_creds()
        p = self.fetch_with({"five_hour": {"utilization": 4.0}, "seven_day": {"utilization": 100.0}})
        self.assertEqual([b["remaining"] for b in p["groups"][0]["buckets"]], [0.0, 0.0])

    def test_weekly_shown_as_one_percent_is_kept_for_claude(self):
        self.valid_creds()
        p = self.fetch_with({"five_hour": {"utilization": 4.0}, "seven_day": {"utilization": 99.2}})
        self.assertEqual([b["remaining"] for b in p["groups"][0]["buckets"]], [96.0, 0.8])

    def test_http_errors_have_readable_messages(self):
        self.valid_creds()
        for code, text in ((401, "rechazo el token"), (403, "rechazo el token"), (429, "(429)"), (500, "Error HTTP 500")):
            with self.subTest(code=code):
                self.assertIn(text, self.fetch_with(error=http_error(code))["error"])

    def test_network_failure(self):
        self.valid_creds()
        p = self.fetch_with(error=urllib.error.URLError("sin red"))
        self.assertIn("Sin conexion con Claude", p["error"])
        self.assertEqual(p["plan"], "pro")


class AntigravityTests(unittest.TestCase):
    def run_agy(self, stdout="", stderr="", error=None, agy="/bin/agy"):
        def run(cmd, **kwargs):
            self.cmd = cmd
            self.assertEqual(kwargs, {"capture_output": True, "text": True, "timeout": 60})
            if error:
                raise error
            return subprocess.CompletedProcess(cmd, 0, stdout, stderr)
        with mock.patch.object(fetch_usage, "find_agy", return_value=agy), \
                mock.patch.object(fetch_usage.subprocess, "run", run):
            return fetch_usage.fetch_antigravity()

    def test_groups_buckets_and_names(self):
        p = self.run_agy(json.dumps(AGY_OK))
        self.assertIsNone(p["error"])
        self.assertEqual(self.cmd, ["/bin/agy", "usage", "--json"])
        self.assertEqual(p["groups"], [
            {"id": "gemini", "name": "Gemini", "buckets": [
                {"id": "gemini-5h", "window": "5h", "remaining": 100.0, "resets_at": "2026-12-16T19:22:16Z"},
                {"id": "gemini-weekly", "window": "weekly", "remaining": 10.2, "resets_at": "2026-12-20T18:40:49Z"}]},
            {"id": "pool", "name": "Claude & ChatGPT", "buckets": [
                {"id": "3p-5h", "window": "5h", "remaining": 0.0, "resets_at": "2026-12-16T16:07:02Z"},
                {"id": "pool-weekly", "window": "weekly", "remaining": 100.0, "resets_at": None}]},
            {"id": "experimental-models", "name": "Experimental Models", "buckets": [
                {"id": "experimental-models-5h", "window": "5h", "remaining": 50.0, "resets_at": None}]},
        ])

    def one_group(self, weekly, five_hour=1.0):
        return {"name": "Gemini Models", "buckets": [
            {"id": "g-5h", "window": "5h", "remaining_fraction": five_hour, "reset_time": "2026-12-19T00:00:00Z"},
            {"id": "g-weekly", "window": "weekly", "remaining_fraction": weekly, "reset_time": "2026-12-20T00:00:00Z"}]}

    def run_one_group(self, weekly):
        p = self.run_agy(json.dumps({"command": {"data": {"groups": [self.one_group(weekly)]}}}))
        return {b["window"]: b["remaining"] for b in p["groups"][0]["buckets"]}

    def test_weekly_exhausted_zeroes_the_five_hour_quota(self):
        self.assertEqual(self.run_one_group(weekly=0.0), {"5h": 0.0, "weekly": 0.0})

    def test_weekly_shown_as_one_percent_is_exhausted(self):
        self.assertEqual(self.run_one_group(weekly=0.007789983414113522), {"5h": 0.0, "weekly": 0.0})

    def test_weekly_shown_as_one_percent_by_rounding_is_exhausted(self):
        self.assertEqual(self.run_one_group(weekly=0.014), {"5h": 0.0, "weekly": 0.0})

    def test_weekly_shown_as_two_percent_is_kept(self):
        self.assertEqual(self.run_one_group(weekly=0.015), {"5h": 100.0, "weekly": 1.5})

    def test_weekly_below_half_a_percent_counts_as_zero(self):
        self.assertEqual(self.run_one_group(weekly=0.004), {"5h": 0.0, "weekly": 0.0})

    def test_an_exhausted_group_does_not_touch_another_group(self):
        groups = [self.one_group(weekly=0.0), {"name": "Claude and GPT models", "buckets": [
            {"id": "p-5h", "window": "5h", "remaining_fraction": 1.0},
            {"id": "p-weekly", "window": "weekly", "remaining_fraction": 0.5}]}]
        p = self.run_agy(json.dumps({"command": {"data": {"groups": groups}}}))
        remaining = [{b["window"]: b["remaining"] for b in g["buckets"]} for g in p["groups"]]
        self.assertEqual(remaining, [{"5h": 0.0, "weekly": 0.0}, {"5h": 100.0, "weekly": 50.0}])

    def test_agy_not_installed(self):
        self.assertIn("No se encontro el comando `agy`", self.run_agy(agy=None)["error"])

    def test_agy_too_slow(self):
        p = self.run_agy(error=subprocess.TimeoutExpired("agy", 60))
        self.assertIn("tardo demasiado", p["error"])

    def test_signed_out(self):
        p = self.run_agy(stdout="Please sign in to continue\nmore")
        self.assertIn("no tiene sesion iniciada", p["error"])

    def test_other_text_output_is_quoted_on_one_line(self):
        p = self.run_agy(stdout="", stderr="boom: algo falló\nsegunda línea")
        self.assertEqual(p["error"], "boom: algo falló")
        long = self.run_agy(stdout="x" * 300)
        self.assertEqual(len(long["error"]), 200)

    def test_empty_output(self):
        self.assertEqual(self.run_agy()["error"], "Respuesta vacia")

    def test_json_without_groups(self):
        p = self.run_agy(json.dumps({"command": {"data": {}}}))
        self.assertIn("no devolvio datos de cuota", p["error"])


class QuotaRuleTests(unittest.TestCase):
    def test_only_the_weekly_and_five_hour_windows_are_zeroed(self):
        groups = [{"id": "g", "name": None, "buckets": [
            {"id": "d", "window": "daily", "remaining": 55.0},
            {"id": "h", "window": "5h", "remaining": 90.0},
            {"id": "w", "window": "weekly", "remaining": 0.4}]}]
        zeroed = fetch_usage.apply_quota_rules("claude", groups)
        self.assertEqual([b["remaining"] for b in zeroed[0]["buckets"]], [55.0, 0.0, 0.0])


class FindAgyTests(unittest.TestCase):
    def test_prefers_path(self):
        with mock.patch.object(fetch_usage.shutil, "which", return_value="/usr/bin/agy"):
            self.assertEqual(fetch_usage.find_agy(), "/usr/bin/agy")

    def test_falls_back_to_local_bin(self):
        with tempfile.TemporaryDirectory() as home, \
                mock.patch.object(fetch_usage.shutil, "which", return_value=None), \
                mock.patch.dict(os.environ, {"HOME": home}):
            self.assertIsNone(fetch_usage.find_agy())
            agy = Path(home) / ".local/bin/agy"
            agy.parent.mkdir(parents=True)
            agy.write_text("")
            self.assertEqual(fetch_usage.find_agy(), str(agy))


class MainTests(unittest.TestCase):
    def run_main(self, *args):
        out = io.StringIO()
        claude = fetch_usage.provider("claude", "Claude")
        agy = fetch_usage.provider("antigravity", "Antigravity")
        with mock.patch.object(sys, "argv", ["fetch_usage.py", *args]), mock.patch.object(sys, "stdout", out), \
                mock.patch.object(fetch_usage, "fetch_claude", return_value=claude), \
                mock.patch.object(fetch_usage, "fetch_antigravity", return_value=agy):
            fetch_usage.main()
        text = out.getvalue()
        self.assertTrue(text.endswith("\n") and text.count("\n") == 1, "una sola línea JSON")
        return json.loads(text)

    def test_prints_every_provider_by_default(self):
        snap = self.run_main()
        self.assertEqual([p["id"] for p in snap["providers"]], ["claude", "antigravity"])
        self.assertRegex(snap["fetched_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")

    def test_keeps_accents_readable_in_the_output(self):
        out = io.StringIO()
        broken = fetch_usage.provider("claude", "Claude", error="Sesión caducada")
        with mock.patch.object(sys, "argv", ["fetch_usage.py", "claude"]), mock.patch.object(sys, "stdout", out), \
                mock.patch.object(fetch_usage, "fetch_claude", return_value=broken):
            fetch_usage.main()
        self.assertIn("Sesión caducada", out.getvalue())

    def test_can_ask_for_one_provider(self):
        self.assertEqual([p["id"] for p in self.run_main("antigravity", "--json")["providers"]], ["antigravity"])
        self.assertEqual([p["id"] for p in self.run_main("claude")["providers"]], ["claude"])


class ClampTests(unittest.TestCase):
    def test_percent_stays_in_range_with_one_decimal(self):
        self.assertEqual(fetch_usage.clamp_pct(-3), 0.0)
        self.assertEqual(fetch_usage.clamp_pct(150), 100.0)
        self.assertEqual(fetch_usage.clamp_pct("42.26"), 42.3)


if __name__ == "__main__":
    unittest.main()
