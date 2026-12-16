//! Opciones de línea de comandos (también para accesos directos).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Launch {
    /// `--settings`: abrir los Ajustes.
    pub settings: bool,
    /// `--panel`: abrir el panel de la bandeja.
    pub panel: bool,
}

impl Launch {
    pub fn from_args(args: &[String]) -> Self {
        let has = |flag: &str| args.iter().any(|a| a == flag);
        Self { settings: has("--settings"), panel: has("--panel") }
    }

    /// Si pide alguna ventana concreta (si no, una segunda instancia muestra el widget).
    pub fn any(&self) -> bool {
        self.settings || self.panel
    }
}
