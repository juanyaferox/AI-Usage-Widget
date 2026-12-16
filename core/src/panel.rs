//! Clic en el icono de la bandeja: abrir o cerrar el panel desplegable.
use std::time::Duration;

/// Si el panel se ocultó por perder el foco hace menos de esto, ese mismo clic
/// en el icono fue quien se lo quitó y no debe volver a abrirlo.
pub const REOPEN_GUARD: Duration = Duration::from_millis(300);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PanelClick {
    Hide,
    Ignore,
    Show,
}

/// `hidden_for`: tiempo desde que el panel se ocultó al perder el foco, si se ocultó así.
pub fn on_icon_click(visible: bool, hidden_for: Option<Duration>) -> PanelClick {
    if visible {
        PanelClick::Hide
    } else if hidden_for.is_some_and(|t| t < REOPEN_GUARD) {
        PanelClick::Ignore
    } else {
        PanelClick::Show
    }
}
