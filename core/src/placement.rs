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

/// Esquina superior izquierda del panel de la bandeja: pegado a la barra de
/// tareas (deducida comparando el icono con el área de trabajo) y centrado en el icono.
pub fn popup_origin(icon: Rect, size: (i32, i32), work: Rect, margin: i32) -> (i32, i32) {
    let (w, h) = size;
    let (cx, cy) = icon.centre();
    let along_x = (cx - w / 2).clamp(work.x + margin, (work.right() - w - margin).max(work.x + margin));
    let along_y = (cy - h / 2).clamp(work.y + margin, (work.bottom() - h - margin).max(work.y + margin));
    if icon.y >= work.bottom() {
        (along_x, work.bottom() - h - margin)
    } else if icon.bottom() <= work.y {
        (along_x, work.y + margin)
    } else if icon.x >= work.right() {
        (work.right() - w - margin, along_y)
    } else if icon.right() <= work.x {
        (work.x + margin, along_y)
    } else {
        // Barra en ocultación automática: el icono cae dentro del área; encima de él.
        let above = (icon.y - h - margin).clamp(work.y + margin, (work.bottom() - h - margin).max(work.y + margin));
        (along_x, above)
    }
}

/// Mueve `pos` lo justo para que una ventana de `size` quede dentro de `work`.
pub fn clamp_into(pos: (i32, i32), size: (i32, i32), work: Rect) -> (i32, i32) {
    let x = pos.0.clamp(work.x, (work.right() - size.0).max(work.x));
    let y = pos.1.clamp(work.y, (work.bottom() - size.1).max(work.y));
    (x, y)
}
