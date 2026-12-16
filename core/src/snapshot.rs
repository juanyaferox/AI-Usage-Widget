//! Snapshot normalizado de cuotas, tal como lo imprime `fetcher/fetch_usage.py`.
//!
//! Glosario:
//! * **provider**: suscripción de la que se leen cuotas (Claude, Antigravity).
//! * **group**: conjunto de cuotas que se consumen juntas dentro de un provider
//!   (Antigravity tiene "Gemini" y "Claude & ChatGPT"; Claude tiene uno sin nombre).
//! * **bucket**: una ventana de cuota (`5h`, `weekly`) con el porcentaje restante.
//! * **stale**: el provider falló en la última consulta y sus grupos son los de la anterior.
use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Snapshot {
    pub fetched_at: String,
    pub providers: Vec<Provider>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Provider {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub plan: Option<String>,
    /// Mensaje legible si la última consulta de este provider falló.
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub groups: Vec<Group>,
    #[serde(default)]
    pub stale: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Group {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub buckets: Vec<Bucket>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Bucket {
    pub id: String,
    pub window: String,
    /// Porcentaje restante, siempre dentro de 0..=100.
    pub remaining: f64,
    #[serde(default)]
    pub resets_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParseError {
    pub detail: String,
    pub output: String,
}

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if self.output.is_empty() {
            write!(f, "El fetcher no devolvió datos ({})", self.detail)
        } else {
            write!(f, "Respuesta inesperada del fetcher: {}", self.output)
        }
    }
}

impl std::error::Error for ParseError {}

const MAX_QUOTED: usize = 240;

/// Interpreta la salida del fetcher. La última línea que empieza por `{` es el
/// snapshot; lo anterior (banners de un shell de login) se ignora.
pub fn parse_output(stdout: &[u8]) -> Result<Snapshot, ParseError> {
    let text = String::from_utf8_lossy(stdout);
    let line = text.lines().rev().map(str::trim).find(|l| l.starts_with('{'));
    let fail = |detail: String| ParseError { detail, output: quote(&text) };
    let line = line.ok_or_else(|| fail("sin JSON".into()))?;
    let mut snap: Snapshot = serde_json::from_str(line).map_err(|e| fail(e.to_string()))?;
    for bucket in snap.providers.iter_mut().flat_map(|p| p.groups.iter_mut()).flat_map(|g| g.buckets.iter_mut()) {
        bucket.remaining = bucket.remaining.clamp(0.0, 100.0);
    }
    Ok(snap)
}

fn quote(text: &str) -> String {
    let trimmed = text.trim();
    match trimmed.char_indices().nth(MAX_QUOTED) {
        Some((cut, _)) => format!("{}…", &trimmed[..cut]),
        None => trimmed.to_string(),
    }
}

/// Si un provider falla sin datos, conserva los grupos de la consulta anterior
/// marcándolos como `stale`, para que un 429 puntual no vacíe el widget.
pub fn merge_stale(prev: Option<&Snapshot>, mut next: Snapshot) -> Snapshot {
    let Some(prev) = prev else { return next };
    for provider in next.providers.iter_mut().filter(|p| p.error.is_some() && p.groups.is_empty()) {
        if let Some(old) = prev.providers.iter().find(|o| o.id == provider.id && !o.groups.is_empty()) {
            provider.groups = old.groups.clone();
            provider.stale = true;
        }
    }
    next
}
