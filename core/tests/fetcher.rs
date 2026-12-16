use std::process::Command;
use std::time::{Duration, Instant};
use usage_core::fetcher::{decode_console, run, FetchError};

fn python() -> Command {
    let mut cmd = Command::new("python3");
    cmd.arg("-");
    cmd
}

const OK_SCRIPT: &str = r#"
import json, sys
print("banner de login")
json.dump({"fetched_at": "t", "providers": [{"id": "x", "name": "X", "error": None, "groups": []}]}, sys.stdout)
print()
"#;

#[test]
fn runs_the_script_from_stdin_and_parses_its_snapshot() {
    let snap = run(python(), OK_SCRIPT, Duration::from_secs(20)).unwrap();
    assert_eq!(snap.providers[0].id, "x");
}

#[test]
fn reports_the_failure_output_of_the_command() {
    let script = "import sys\nsys.stderr.write('no hay python bueno')\nsys.exit(3)\n";
    let err = run(python(), script, Duration::from_secs(20)).unwrap_err();
    assert!(matches!(err, FetchError::Failed { code: Some(3), .. }), "{err:?}");
    assert!(err.to_string().contains("no hay python bueno"), "{err}");
}

#[test]
fn stops_a_command_that_takes_too_long() {
    let started = Instant::now();
    let err = run(python(), "import time\ntime.sleep(30)\n", Duration::from_millis(500)).unwrap_err();
    assert!(matches!(err, FetchError::Timeout(_)), "{err:?}");
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn reports_a_missing_program() {
    let err = run(Command::new("no-existe-este-programa"), "", Duration::from_secs(5)).unwrap_err();
    assert!(matches!(err, FetchError::Spawn(_)), "{err:?}");
}

#[test]
fn decodes_utf16_messages_printed_by_wsl_exe() {
    let utf16: Vec<u8> = "Sin distribución\r\n".encode_utf16().flat_map(u16::to_le_bytes).collect();
    assert_eq!(decode_console(&utf16), "Sin distribución");
    assert_eq!(decode_console("hola\n".as_bytes()), "hola");
}

#[test]
fn on_windows_the_fetcher_runs_through_a_wsl_login_shell() {
    use usage_core::fetcher::wsl_args;
    assert_eq!(wsl_args(None), ["-e", "bash", "-lc", "exec python3 -"]);
    assert_eq!(wsl_args(Some("  ")), ["-e", "bash", "-lc", "exec python3 -"]);
    assert_eq!(wsl_args(Some(" Ubuntu-24.04 ")), ["-d", "Ubuntu-24.04", "-e", "bash", "-lc", "exec python3 -"]);
}

#[cfg(not(windows))]
#[test]
fn outside_windows_the_fetcher_runs_in_a_local_login_shell() {
    use usage_core::fetcher::fetch_command;
    let cmd = fetch_command(Some("Ubuntu"));
    assert_eq!(cmd.get_program(), "bash");
    assert_eq!(cmd.get_args().collect::<Vec<_>>(), ["-lc", "exec python3 -"]);
}

#[test]
fn every_failure_has_a_readable_message() {
    assert_eq!(FetchError::Spawn("no existe".into()).to_string(), "No se pudo ejecutar WSL: no existe");
    assert_eq!(FetchError::Timeout(Duration::from_secs(90)).to_string(), "WSL no respondió en 90 s");
    assert_eq!(FetchError::Failed { code: None, output: "x".into() }.to_string(), "El fetcher terminó con código ?: x");
}
