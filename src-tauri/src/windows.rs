//! Ventanas de la app: widget de escritorio, panel de la bandeja y Ajustes.
use crate::platform;
use crate::state::Shared;
use serde_json::json;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, Runtime, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use usage_core::appearance::{changes, Appearance, Changes};
use usage_core::launch::Launch;
use usage_core::panel::{on_icon_click, PanelClick};
use usage_core::placement::{
    clamp_into, initial_widget_origin, popup_origin, right_docked_origin, snaps_to_right, Rect,
};
use usage_core::window_state::WidgetState;

pub const WIDGET: &str = "widget";
pub const TRAY: &str = "tray";
pub const SETTINGS: &str = "settings";

/// Separación del panel respecto a la barra de tareas y del widget respecto al borde (px lógicos).
const PANEL_MARGIN: f64 = 12.0;
const WIDGET_MARGIN: f64 = 24.0;
/// Distancia al borde derecho en la que el widget se engancha al soltarlo (px lógicos).
const DOCK_SNAP: f64 = 24.0;

fn shared<R: Runtime>(app: &AppHandle<R>) -> Arc<Shared> {
    app.state::<Arc<Shared>>().inner().clone()
}

fn work_rect(monitor: &Monitor) -> Rect {
    let wa = monitor.work_area();
    Rect { x: wa.position.x, y: wa.position.y, w: wa.size.width as i32, h: wa.size.height as i32 }
}

fn outer_size<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<(i32, i32)> {
    let size = window.outer_size()?;
    Ok((size.width as i32, size.height as i32))
}

/// Marco invisible de la ventana a la derecha del contenido (px físicos): el
/// área cliente es lo que se ve. Pegado a la derecha se compensa para que la
/// píldora toque el borde de la pantalla y no su marco transparente.
fn right_frame<R: Runtime>(window: &WebviewWindow<R>) -> i32 {
    let (Ok(outer), Ok(outer_px), Ok(inner), Ok(inner_px)) =
        (window.outer_position(), window.outer_size(), window.inner_position(), window.inner_size())
    else {
        return 0;
    };
    (outer.x + outer_px.width as i32) - (inner.x + inner_px.width as i32)
}

/// Posición del widget pegado a la derecha del área de trabajo, a la altura `y`.
fn docked_origin<R: Runtime>(window: &WebviewWindow<R>, work: Rect, y: i32) -> tauri::Result<(i32, i32)> {
    Ok(right_docked_origin(y, outer_size(window)?, work, right_frame(window)))
}

fn widget_state<R: Runtime>(app: &AppHandle<R>) -> WidgetState {
    WidgetState::from_json(&shared(app).window_state.get())
}

/// Área de trabajo del monitor que contiene el punto, o la del principal.
fn work_area_at<R: Runtime>(window: &WebviewWindow<R>, x: i32, y: i32) -> Option<Rect> {
    let monitor = window
        .monitor_from_point(x as f64, y as f64)
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())?;
    Some(work_rect(&monitor))
}

pub fn create_widget<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<WebviewWindow<R>> {
    let window = WebviewWindowBuilder::new(app, WIDGET, WebviewUrl::App("widget.html".into()))
        .title("AI Usage")
        .inner_size(340.0, 320.0)
        .decorations(false)
        .transparent(true)
        // Evita el destello blanco antes del primer pintado de WebView2.
        .no_redirection_bitmap(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .skip_taskbar(true)
        .visible(false)
        .build()?;
    platform::clear_backdrop(&window);
    place_widget(&window, widget_state(app))?;
    Ok(window)
}

/// Donde se dejó o, la primera vez, arriba a la derecha del monitor principal.
/// Si está pegado a la derecha, se recoloca ahí con el tamaño actual.
fn place_widget<R: Runtime>(window: &WebviewWindow<R>, state: WidgetState) -> tauri::Result<()> {
    // Sin posición guardada, (0, 0) está siempre en el monitor principal.
    let (x, y) = state.position.unwrap_or_default();
    let Some(work) = work_area_at(window, x, y) else { return Ok(()) };
    let margin = (WIDGET_MARGIN * window.scale_factor()?) as i32;
    let (x, y) = if state.docked_right {
        docked_origin(window, work, state.position.map_or(work.y + margin, |p| p.1))?
    } else {
        initial_widget_origin(state.position, outer_size(window)?, work, margin)
    };
    window.set_position(PhysicalPosition::new(x, y))
}

pub fn create_tray_panel<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<WebviewWindow<R>> {
    let panel = WebviewWindowBuilder::new(app, TRAY, WebviewUrl::App("tray.html".into()))
        .title("AI Usage")
        .inner_size(320.0, 420.0)
        .decorations(false)
        .transparent(true)
        // Evita el destello blanco antes del primer pintado de WebView2.
        .no_redirection_bitmap(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible(false)
        .build()?;
    platform::clear_backdrop(&panel);
    Ok(panel)
}

fn show_window<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    window.unminimize()?;
    window.show()?;
    window.set_focus()
}

pub fn open_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(SETTINGS) {
        return show_window(&w);
    }
    match WebviewWindowBuilder::new(app, SETTINGS, WebviewUrl::App("settings.html".into()))
        .title("Ajustes · AI Usage")
        .inner_size(1200.0, 800.0)
        .min_inner_size(760.0, 520.0)
        .theme(Some(Theme::Dark))
        .center()
        .build()
    {
        Ok(w) => w.set_focus(),
        Err(e) => app.get_webview_window(SETTINGS).map_or(Err(e), |w| show_window(&w)),
    }
}

/// Muestra el widget si el usuario no lo dejó oculto (lo llama la UI tras el primer pintado).
pub fn widget_ready<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    match app.get_webview_window(WIDGET) {
        Some(w) if widget_state(app).visible => w.show(),
        _ => Ok(()),
    }
}

pub fn set_widget_visible<R: Runtime>(app: &AppHandle<R>, visible: bool) -> tauri::Result<()> {
    let Some(w) = app.get_webview_window(WIDGET) else { return Ok(()) };
    if visible {
        show_window(&w)?;
        let _ = keep_on_screen(&w);
    } else {
        w.hide()?;
    }
    let _ = shared(app).window_state.update(json!({ "visible": visible }));
    Ok(())
}

pub fn toggle_widget<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let visible = app.get_webview_window(WIDGET).map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false);
    set_widget_visible(app, !visible)
}

/// Atiende `--settings` y `--panel`. Devuelve si pedían alguna ventana.
pub fn handle_launch<R: Runtime>(app: &AppHandle<R>, launch: Launch) -> bool {
    if launch.settings {
        let _ = open_settings(app);
    }
    if launch.panel {
        let _ = open_panel_at_corner(app);
    }
    launch.any()
}

/// Sin clic no hay icono de referencia: el panel se ancla a la esquina inferior derecha.
fn open_panel_at_corner<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let Some(panel) = app.get_webview_window(TRAY) else { return Ok(()) };
    let Some(work) = panel.primary_monitor()?.map(|m| work_rect(&m)) else { return Ok(()) };
    toggle_tray_panel(app, Rect { x: work.x + work.w - 2, y: work.y + work.h - 2, w: 1, h: 1 })
}

/// Clic izquierdo en el icono: abre o cierra el panel anclado al icono.
pub fn toggle_tray_panel<R: Runtime>(app: &AppHandle<R>, icon: Rect) -> tauri::Result<()> {
    let Some(panel) = app.get_webview_window(TRAY) else { return Ok(()) };
    let hidden_for = shared(app).tray_hidden_at.lock().expect("tray").map(|t| t.elapsed());
    match on_icon_click(panel.is_visible()?, hidden_for) {
        PanelClick::Hide => panel.hide(),
        PanelClick::Ignore => Ok(()),
        PanelClick::Show => show_tray_panel(&panel, icon),
    }
}

fn show_tray_panel<R: Runtime>(panel: &WebviewWindow<R>, icon: Rect) -> tauri::Result<()> {
    *shared(panel.app_handle()).tray_anchor.lock().expect("tray") = Some(icon);
    place_tray_panel(panel)?;
    panel.show()?;
    panel.set_focus()
}

pub fn tray_panel_lost_focus<R: Runtime>(window: &tauri::Window<R>) {
    let _ = window.hide();
    *shared(window.app_handle()).tray_hidden_at.lock().expect("tray") = Some(Instant::now());
}

fn place_tray_panel<R: Runtime>(panel: &WebviewWindow<R>) -> tauri::Result<()> {
    let app = panel.app_handle();
    let Some(icon) = *shared(app).tray_anchor.lock().expect("tray") else { return Ok(()) };
    let Some(work) = work_area_at(panel, icon.x + icon.w / 2, icon.y + icon.h / 2) else { return Ok(()) };
    let margin = (PANEL_MARGIN * panel.scale_factor()?) as i32;
    let (x, y) = popup_origin(icon, outer_size(panel)?, work, margin);
    panel.set_position(PhysicalPosition::new(x, y))
}

/// Ajusta la ventana al tamaño de su contenido (px lógicos) sin sacarla de la pantalla.
pub fn fit<R: Runtime>(window: &WebviewWindow<R>, width: f64, height: f64) -> tauri::Result<()> {
    window.set_size(tauri::LogicalSize::new(width.ceil(), height.ceil()))?;
    match window.label() {
        TRAY => place_tray_panel(window),
        _ => keep_on_screen(window),
    }
}

fn keep_on_screen<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    let pos = window.outer_position()?;
    let Some(work) = work_area_at(window, pos.x, pos.y) else { return Ok(()) };
    let next = if widget_state(window.app_handle()).docked_right {
        docked_origin(window, work, pos.y)?
    } else {
        clamp_into((pos.x, pos.y), outer_size(window)?, work)
    };
    if next != (pos.x, pos.y) {
        window.set_position(PhysicalPosition::new(next.0, next.1))?;
    }
    Ok(())
}

/// Aspecto que pone Windows: desenfoque del escritorio, sombra, esquinas y "siempre visible".
pub fn apply_appearance<R: Runtime>(window: &WebviewWindow<R>, next: Appearance) -> tauri::Result<()> {
    let previous = shared(window.app_handle()).appearance.lock().expect("appearance").insert(window.label().to_string(), next);
    apply_dwm(window, changes(previous, next))?;
    match window.label() {
        WIDGET => window.set_always_on_top(next.pinned),
        _ => Ok(()),
    }
}

/// Solo lo que cambia: cada llamada a DWM rehace la composición de la ventana.
fn apply_dwm<R: Runtime>(window: &WebviewWindow<R>, todo: Changes) -> tauri::Result<()> {
    if let Some(on) = todo.blur {
        platform::set_acrylic(window, on);
    }
    if let Some(radius) = todo.corners {
        platform::style_corners(window, radius);
    }
    todo.shadow.map_or(Ok(()), |on| window.set_shadow(on))
}

/// Eventos de ventana que la app atiende.
pub fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    match (window.label(), event) {
        (TRAY, WindowEvent::Focused(false)) => tray_panel_lost_focus(window),
        (WIDGET, WindowEvent::Moved(pos)) if !window.is_minimized().unwrap_or(false) => {
            widget_moved(window.app_handle(), *pos)
        }
        // Cerrar el widget o el panel (Alt+F4) solo los oculta; la app sigue en la bandeja.
        (WIDGET | TRAY, WindowEvent::CloseRequested { api, .. }) => {
            api.prevent_close();
            let _ = window.hide();
        }
        _ => {}
    }
}

/// Guarda la posición del widget cuando deja de moverse (evita escribir en cada píxel).
/// Si lo sueltan junto al borde derecho, lo engancha ahí y lo recuerda.
pub fn widget_moved<R: Runtime>(app: &AppHandle<R>, pos: PhysicalPosition<i32>) {
    let shared = shared(app);
    let generation = {
        let mut g = shared.move_generation.lock().expect("move");
        *g += 1;
        *g
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(600)).await;
        if *shared.move_generation.lock().expect("move") == generation {
            settle_widget(&app, &shared, pos);
        }
    });
}

/// Engancha el widget al borde derecho si se soltó cerca y guarda dónde quedó;
/// si no, lo guarda libre (`dockedRight` se quita del fichero).
fn settle_widget<R: Runtime>(app: &AppHandle<R>, shared: &Shared, pos: PhysicalPosition<i32>) {
    let snap = app.get_webview_window(WIDGET).and_then(|window| {
        let work = work_area_at(&window, pos.x, pos.y)?;
        let target = docked_origin(&window, work, pos.y).ok()?;
        let threshold = (DOCK_SNAP * window.scale_factor().ok()?).round() as i32;
        snaps_to_right(pos.x, target.0, threshold).then_some((window, target))
    });
    let patch = match snap {
        Some((window, (x, y))) => {
            if (pos.x, pos.y) != (x, y) {
                let _ = window.set_position(PhysicalPosition::new(x, y));
            }
            json!({ "x": x, "y": y, "dockedRight": true })
        }
        None => json!({ "x": pos.x, "y": pos.y, "dockedRight": null }),
    };
    let _ = shared.window_state.update(patch);
}
