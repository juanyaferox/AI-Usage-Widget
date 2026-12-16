//! Registro mínimo para diagnosticar en Windows (en release no hay consola ni
//! devtools). En la app vive en %LOCALAPPDATA%\\dev.ferox.aiusage\\logs.
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub const FILE: &str = "aiusage.log";
pub const OLD_FILE: &str = "aiusage.old.log";
/// Al pasar de este tamaño el log se aparta a `OLD_FILE` y se empieza otro.
pub const MAX_BYTES: u64 = 512 * 1024;

/// Añade `[segundos-unix] línea` al log de `dir`; nunca falla (es solo diagnóstico).
pub fn append(dir: &Path, line: &str) {
    let _ = std::fs::create_dir_all(dir);
    let path = dir.join(FILE);
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > MAX_BYTES) {
        let _ = std::fs::rename(&path, dir.join(OLD_FILE));
    }
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[{secs}] {line}");
    }
}
