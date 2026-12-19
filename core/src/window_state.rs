//! Estado guardado del widget (window-state.json), leído una vez y con valores por defecto.
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WidgetState {
    /// Esquina superior izquierda en px físicos, si el usuario lo movió.
    pub position: Option<(i32, i32)>,
    /// Si estaba visible al cerrar (por defecto sí).
    pub visible: bool,
    /// Pegado al borde derecho del área de trabajo: se recoloca ahí al cambiar de tamaño.
    pub docked_right: bool,
}

impl WidgetState {
    pub fn from_json(value: &Value) -> Self {
        let coord = |k: &str| value[k].as_i64().map(|v| v as i32);
        Self {
            position: coord("x").zip(coord("y")),
            visible: value["visible"].as_bool().unwrap_or(true),
            docked_right: value["dockedRight"].as_bool().unwrap_or(false),
        }
    }
}
