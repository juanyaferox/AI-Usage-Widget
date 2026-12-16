//! Ejecuta el fetcher de Python dentro de WSL y devuelve su snapshot.
//!
//! El script va embebido en el ejecutable y se pasa por stdin a `python3 -`,
//! así el `.exe` no depende de ninguna ruta de WSL ni hay que desplegar nada.
use crate::snapshot::{parse_output, ParseError, Snapshot};
use std::fmt;
use std::io::{Read, Write};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::thread;
use std::time::{Duration, Instant};

/// Código del fetcher, embebido en tiempo de compilación.
pub const SCRIPT: &str = include_str!("../../fetcher/fetch_usage.py");

/// Shell de login para que `agy` y `python3` tengan el mismo PATH que en la terminal.
const SHELL_ARGS: [&str; 3] = ["bash", "-lc", "exec python3 -"];

/// Argumentos de `wsl.exe`: distro indicada (si no está vacía) y shell de login.
pub fn wsl_args(distro: Option<&str>) -> Vec<&str> {
    let distro = distro.map(str::trim).filter(|d| !d.is_empty());
    let select = distro.map(|d| vec!["-d", d]).unwrap_or_default();
    select.into_iter().chain(["-e"]).chain(SHELL_ARGS).collect()
}

/// Comando que lanza el fetcher. En Windows pasa por `wsl.exe` (distro por
/// defecto o la indicada); en Linux se ejecuta directamente (desarrollo).
pub fn fetch_command(distro: Option<&str>) -> Command {
    let (program, args) = if cfg!(windows) { ("wsl.exe", wsl_args(distro)) } else { (SHELL_ARGS[0], SHELL_ARGS[1..].to_vec()) };
    let mut cmd = Command::new(program);
    cmd.args(args);
    cmd
}

#[derive(Debug)]
pub enum FetchError {
    Spawn(String),
    Timeout(Duration),
    Failed { code: Option<i32>, output: String },
    Parse(ParseError),
}

impl fmt::Display for FetchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            FetchError::Spawn(e) => write!(f, "No se pudo ejecutar WSL: {e}"),
            FetchError::Timeout(t) => write!(f, "WSL no respondió en {} s", t.as_secs()),
            FetchError::Failed { code, output } => {
                let code = code.map_or_else(|| "?".to_string(), |c| c.to_string());
                write!(f, "El fetcher terminó con código {code}: {output}")
            }
            FetchError::Parse(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for FetchError {}

/// Lanza `cmd`, le escribe `script` por stdin y espera como mucho `timeout`.
pub fn run(mut cmd: Command, script: &str, timeout: Duration) -> Result<Snapshot, FetchError> {
    hide_console(&mut cmd);
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| FetchError::Spawn(e.to_string()))?;

    let mut stdin = child.stdin.take().expect("stdin con pipe");
    let script = script.to_owned();
    // Hilo aparte: si el proceso no lee stdin, la escritura no bloquea la espera.
    thread::spawn(move || stdin.write_all(script.as_bytes()));
    let stdout = drain(child.stdout.take().expect("stdout con pipe"));
    let stderr = drain(child.stderr.take().expect("stderr con pipe"));

    let status = wait_with_timeout(&mut child, timeout)?;
    let stdout = stdout.join().unwrap_or_default();
    let stderr = stderr.join().unwrap_or_default();
    outcome(status, &stdout, &stderr)
}

/// Espera a que termine; si pasa `timeout`, lo mata.
fn wait_with_timeout(child: &mut Child, timeout: Duration) -> Result<ExitStatus, FetchError> {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait().map_err(|e| FetchError::Spawn(e.to_string()))? {
            Some(status) => return Ok(status),
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(FetchError::Timeout(timeout));
            }
            None => thread::sleep(Duration::from_millis(50)),
        }
    }
}

/// Snapshot si la salida lo contiene; si no, el error con lo que dijo el proceso.
fn outcome(status: ExitStatus, stdout: &[u8], stderr: &[u8]) -> Result<Snapshot, FetchError> {
    match parse_output(stdout) {
        Ok(snapshot) => Ok(snapshot),
        Err(_) if !status.success() => Err(FetchError::Failed {
            code: status.code(),
            output: first_non_empty(&[decode_console(stderr), decode_console(stdout)]),
        }),
        Err(e) => Err(FetchError::Parse(e)),
    }
}

fn drain<R: Read + Send + 'static>(mut source: R) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = source.read_to_end(&mut buf);
        buf
    })
}

fn first_non_empty(texts: &[String]) -> String {
    texts.iter().find(|t| !t.is_empty()).cloned().unwrap_or_default()
}

/// `wsl.exe` escribe sus propios mensajes en UTF-16LE; los del proceso Linux en UTF-8.
pub fn decode_console(bytes: &[u8]) -> String {
    let nuls = bytes.iter().skip(1).step_by(2).filter(|&&b| b == 0).count();
    let looks_utf16 = bytes.len() >= 2 && nuls * 2 >= bytes.len() / 2;
    let text = if looks_utf16 {
        let units: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    };
    text.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').to_string()
}

#[cfg(windows)]
fn hide_console(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_cmd: &mut Command) {}
