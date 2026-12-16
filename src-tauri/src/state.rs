//! Estado compartido de la app. Cada dato tiene un único escritor:
//! el poller escribe `usage`, `update_settings` escribe los ajustes y los
//! eventos de ventana escriben `window_state`.
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;
use tokio::sync::Notify;
use usage_core::placement::Rect;
use usage_core::snapshot::Snapshot;
use usage_core::store::JsonStore;

/// Lo que ven las ventanas: último snapshot válido, último error global y si hay
/// una consulta en curso.
#[derive(Debug, Clone, Default, Serialize)]
pub struct UsageState {
    pub snapshot: Option<Snapshot>,
    pub error: Option<String>,
    pub fetching: bool,
}

/// Aspecto nativo aplicado a una ventana (para no repetir llamadas a DWM).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Appearance {
    pub blur: bool,
    pub shadow: bool,
    pub radius: u32,
    pub pinned: bool,
}

pub struct Shared {
    pub usage: Mutex<UsageState>,
    pub refresh: Notify,
    /// Preferencias del usuario (las define y valida la UI; aquí solo se guardan).
    pub settings: JsonStore,
    /// Estado de ventanas: posición y visibilidad del widget.
    pub window_state: JsonStore,
    /// Icono de la bandeja en el último clic, para anclar el panel.
    pub tray_anchor: Mutex<Option<Rect>>,
    /// Momento en que el panel se ocultó al perder el foco (evita reabrirlo con el mismo clic).
    pub tray_hidden_at: Mutex<Option<Instant>>,
    /// Último aspecto aplicado a cada ventana, por etiqueta.
    pub appearance: Mutex<HashMap<String, Appearance>>,
    /// Contador para guardar la posición del widget solo al terminar de moverlo.
    pub move_generation: Mutex<u64>,
}

impl Shared {
    pub fn new(config_dir: &Path) -> Self {
        Self {
            usage: Mutex::new(UsageState::default()),
            refresh: Notify::new(),
            settings: JsonStore::open(config_dir.join("settings.json")),
            window_state: JsonStore::open(config_dir.join("window-state.json")),
            tray_anchor: Mutex::new(None),
            tray_hidden_at: Mutex::new(None),
            appearance: Mutex::new(HashMap::new()),
            move_generation: Mutex::new(0),
        }
    }

    pub fn usage(&self) -> UsageState {
        self.usage.lock().expect("usage").clone()
    }

    /// Distro de WSL elegida en Ajustes; vacía = la distro por defecto.
    pub fn wsl_distro(&self) -> Option<String> {
        self.settings.get().get("wslDistro").and_then(|v| v.as_str()).map(str::to_owned).filter(|d| !d.trim().is_empty())
    }
}
