//! Aspecto nativo de una ventana (desenfoque, sombra, esquinas, fijada) y qué
//! hay que cambiar en DWM al pasar de un aspecto a otro.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Appearance {
    pub blur: bool,
    pub shadow: bool,
    /// Radio que recorta Windows: 0, 4 u 8 px.
    pub radius: u32,
    pub pinned: bool,
}

/// Cambios para DWM; `None` = no tocar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Changes {
    pub blur: Option<bool>,
    pub shadow: Option<bool>,
    pub corners: Option<u32>,
}

/// Cada llamada a DWM rehace la composición de la ventana, así que solo se toca
/// lo que cambia. La primera vez no se "apaga" nada: hacerlo rompe la transparencia.
pub fn changes(previous: Option<Appearance>, next: Appearance) -> Changes {
    let toggle = |was: Option<bool>, now: bool| match was {
        Some(was) if was == now => None,
        None if !now => None,
        _ => Some(now),
    };
    Changes {
        blur: toggle(previous.map(|p| p.blur), next.blur),
        shadow: toggle(previous.map(|p| p.shadow), next.shadow),
        corners: Some(next.radius).filter(|r| previous.map(|p| p.radius) != Some(*r)),
    }
}
