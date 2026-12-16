//! Geometría de ventanas en píxeles físicos: dónde abrir el panel de la bandeja
//! y cómo devolver a la pantalla un widget guardado fuera de ella.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Rect {
    fn right(&self) -> i32 {
        self.x + self.w
    }
    fn bottom(&self) -> i32 {
        self.y + self.h
    }
    fn centre(&self) -> (i32, i32) {
        (self.x + self.w / 2, self.y + self.h / 2)
    }
}

/// Esquina superior izquierda del panel de la bandeja, centrado en el icono y
/// dentro del área de trabajo. Con la barra de tareas a un lado se centra en la
/// altura del icono; si no (abajo, arriba u ocultación automática), va encima del icono
/// y el recorte lo pega al borde que toca.
pub fn popup_origin(icon: Rect, size: (i32, i32), work: Rect, margin: i32) -> (i32, i32) {
    let (w, h) = size;
    let (cx, cy) = icon.centre();
    let fit = |v: i32, start: i32, end: i32, len: i32| v.clamp(start + margin, (end - len - margin).max(start + margin));
    let on_side = icon.x >= work.right() || icon.right() <= work.x;
    let y = if on_side { cy - h / 2 } else { icon.y - h - margin };
    (fit(cx - w / 2, work.x, work.right(), w), fit(y, work.y, work.bottom(), h))
}

/// Mueve `pos` lo justo para que una ventana de `size` quede dentro de `work`.
pub fn clamp_into(pos: (i32, i32), size: (i32, i32), work: Rect) -> (i32, i32) {
    let x = pos.0.clamp(work.x, (work.right() - size.0).max(work.x));
    let y = pos.1.clamp(work.y, (work.bottom() - size.1).max(work.y));
    (x, y)
}

/// Posición inicial del widget: donde se dejó (devuelta a la pantalla si hace
/// falta) o, la primera vez, arriba a la derecha con un margen.
pub fn initial_widget_origin(saved: Option<(i32, i32)>, size: (i32, i32), work: Rect, margin: i32) -> (i32, i32) {
    match saved {
        Some(pos) => clamp_into(pos, size, work),
        None => (work.right() - size.0 - margin, work.y + margin),
    }
}
