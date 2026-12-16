//! Entradas del menú contextual del icono de la bandeja.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MenuAction {
    ToggleWidget,
    Refresh,
    Settings,
    Quit,
}

impl MenuAction {
    /// En el orden del menú (el separador va antes de Salir).
    pub const ALL: [MenuAction; 4] = [Self::ToggleWidget, Self::Refresh, Self::Settings, Self::Quit];

    /// Texto del elemento; al ser único, también es su identificador en el menú.
    pub fn label(self) -> &'static str {
        match self {
            Self::ToggleWidget => "Mostrar u ocultar widget",
            Self::Refresh => "Actualizar ahora",
            Self::Settings => "Ajustes",
            Self::Quit => "Salir",
        }
    }

    pub fn from_label(label: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|a| a.label() == label)
    }
}
