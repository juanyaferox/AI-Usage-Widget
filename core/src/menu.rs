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

    pub fn id(self) -> &'static str {
        match self {
            Self::ToggleWidget => "widget",
            Self::Refresh => "refresh",
            Self::Settings => "settings",
            Self::Quit => "quit",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::ToggleWidget => "Mostrar u ocultar widget",
            Self::Refresh => "Actualizar ahora",
            Self::Settings => "Ajustes",
            Self::Quit => "Salir",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|a| a.id() == id)
    }
}
