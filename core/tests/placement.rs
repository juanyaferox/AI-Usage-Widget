use usage_core::placement::{clamp_into, popup_origin, right_docked_origin, snaps_to_right, Rect};

// Pantalla 1920x1080 con barra de tareas de 48 px abajo.
const WORK: Rect = Rect { x: 0, y: 0, w: 1920, h: 1032 };

#[test]
fn popup_sits_above_a_bottom_taskbar_centred_on_the_icon() {
    let icon = Rect { x: 1700, y: 1040, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), WORK, 12), (1556, 620));
}

#[test]
fn popup_never_leaves_the_work_area_on_the_right() {
    let icon = Rect { x: 1880, y: 1040, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), WORK, 12), (1588, 620));
}

#[test]
fn popup_goes_below_a_top_taskbar() {
    let work = Rect { x: 0, y: 48, w: 1920, h: 1032 };
    let icon = Rect { x: 1700, y: 8, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), work, 12), (1556, 60));
}

#[test]
fn popup_sits_left_of_a_right_taskbar() {
    let work = Rect { x: 0, y: 0, w: 1872, h: 1080 };
    let icon = Rect { x: 1880, y: 900, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), work, 12), (1540, 668));
}

#[test]
fn clamp_brings_an_offscreen_window_back() {
    assert_eq!(clamp_into((2500, -40), (340, 300), WORK), (1580, 0));
    assert_eq!(clamp_into((100, 200), (340, 300), WORK), (100, 200));
}

#[test]
fn with_an_autohide_taskbar_the_popup_sits_above_the_icon() {
    // Con ocultación automática el área de trabajo es toda la pantalla y el icono queda dentro.
    let work = Rect { x: 0, y: 0, w: 2560, h: 1440 };
    let icon = Rect { x: 2300, y: 1400, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (400, 500), work, 15), (2116, 885));
}

#[test]
fn popup_sits_right_of_a_left_taskbar() {
    let work = Rect { x: 48, y: 0, w: 1872, h: 1080 };
    let icon = Rect { x: 8, y: 900, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), work, 12), (60, 668));
}

#[test]
fn on_a_side_taskbar_the_popup_is_centred_on_the_icon_height() {
    let work = Rect { x: 0, y: 0, w: 1872, h: 1080 };
    let icon = Rect { x: 1880, y: 300, w: 32, h: 32 };
    assert_eq!(popup_origin(icon, (320, 400), work, 12), (1540, 116));
}

#[test]
fn clamp_lifts_a_window_that_hangs_below_the_work_area() {
    assert_eq!(clamp_into((100, 1000), (340, 300), WORK), (100, 732));
}

#[test]
fn an_icon_touching_the_edge_of_a_side_taskbar_still_centres_the_popup() {
    let right = Rect { x: 0, y: 0, w: 1872, h: 1080 };
    assert_eq!(popup_origin(Rect { x: 1872, y: 300, w: 32, h: 32 }, (320, 400), right, 12), (1540, 116));
    let left = Rect { x: 48, y: 0, w: 1872, h: 1080 };
    assert_eq!(popup_origin(Rect { x: 16, y: 300, w: 32, h: 32 }, (320, 400), left, 12), (60, 116));
}

#[test]
fn a_right_docked_widget_puts_its_visible_content_on_the_work_area_edge() {
    // Monitor vertical a la derecha del escritorio (x no empieza en 0) y marco invisible de 9 px.
    let work = Rect { x: 2560, y: -209, w: 1080, h: 1920 };
    let (x, y) = right_docked_origin(939, (648, 133), work, 9);
    assert_eq!((x, y), (3001, 939));
    assert_eq!(x + 648 - 9, work.x + work.w, "el contenido visible toca el borde derecho");
}

#[test]
fn right_docked_origin_keeps_the_widget_inside_the_work_area_vertically() {
    let work = Rect { x: 0, y: 100, w: 800, h: 600 };
    assert_eq!(right_docked_origin(50, (200, 100), work, 0), (600, 100), "no se sale por arriba");
    assert_eq!(right_docked_origin(650, (200, 100), work, 0), (600, 600), "no se sale por abajo");
    assert_eq!(right_docked_origin(10, (200, 700), work, 0), (600, 100), "si no cabe, arriba del todo");
}

#[test]
fn the_widget_only_docks_when_released_close_to_the_right_edge() {
    assert!(snaps_to_right(3001, 3001, 30), "ya pegado");
    assert!(snaps_to_right(3031, 3001, 30), "justo en el límite por la derecha");
    assert!(snaps_to_right(2971, 3001, 30), "justo en el límite por la izquierda");
    assert!(!snaps_to_right(3032, 3001, 30), "un píxel más allá por la derecha");
    assert!(!snaps_to_right(2970, 3001, 30), "un píxel más allá por la izquierda");
    assert!(snaps_to_right(100, 100, 0), "sin margen, clavado");
    assert!(!snaps_to_right(101, 100, 0), "sin margen, despegado");
}
