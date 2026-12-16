//! Ventanas de la app: widget de escritorio, panel de la bandeja y Ajustes.
use crate::platform;
use crate::state::{Appearance, Shared};
use serde_json::json;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, Runtime, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use usage_core::placement::{clamp_into, popup_origin, Rect};

pub const WIDGET: &str = "widget";
pub const TRAY: &str = "tray";
pub const SETTINGS: &str = "settings";

const MARGIN: f64 = 12.0;
/// Si el panel se ocultó por perder el foco hace menos de esto, el clic en el
/// icono que lo provocó no debe volver a abrirlo.
const REOPEN_GUARD: Duration = Duration::from_millis(300);

fn shared<R: Runtime>(app: &AppHandle<R>) -> Arc<Shared> {
    app.state::<Arc<Shared>>().inner().clone()
}

fn work_rect(monitor: &Monitor) -> Rect {
    let wa = monitor.work_area();
    Rect { x: wa.position.x, y: wa.position.y, w: wa.size.width as i32, h: wa.size.height as i32 }
}

/// Área de trabajo del monitor que contiene el punto, o la del principal.
fn work_area_at<R: Runtime>(app: &AppHandle<R>, x: i32, y: i32) -> Option<Rect> {
    let monitor = app
        .monitor_from_point(x as f64, y as f64)
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten())?;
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
    let saved = shared(app).window_state.get();
    let saved_pos = saved["x"].as_i64().zip(saved["y"].as_i64()).map(|(x, y)| (x as i32, y as i32));
    let position = match saved_pos {
        Some((x, y)) => work_area_at(app, x, y).map(|work| clamp_into((x, y), (340, 320), work)),
        None => app.primary_monitor().ok().flatten().map(|m| {
            let work = work_rect(&m);
            let margin = (24.0 * m.scale_factor()) as i32;
            let width = (340.0 * m.scale_factor()) as i32;
            (work.x + work.w - width - margin, work.y + margin)
        }),
    };
    if let Some((x, y)) = position {
        window.set_position(PhysicalPosition::new(x, y))?;
    }
    Ok(window)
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

pub fn open_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(SETTINGS) {
        w.unminimize()?;
        w.show()?;
        return w.set_focus();
    }
    WebviewWindowBuilder::new(app, SETTINGS, WebviewUrl::App("settings.html".into()))
        .title("Ajustes · AI Usage")
        .inner_size(1200.0, 800.0)
        .min_inner_size(760.0, 520.0)
        .theme(Some(Theme::Dark))
        .center()
        .build()?
        .set_focus()
}

/// Muestra el widget si el usuario no lo dejó oculto (lo llama la UI tras el primer pintado).
pub fn widget_ready<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let visible = shared(app).window_state.get()["visible"].as_bool().unwrap_or(true);
    match app.get_webview_window(WIDGET) {
        Some(w) if visible => w.show(),
        _ => Ok(()),
    }
}

pub fn set_widget_visible<R: Runtime>(app: &AppHandle<R>, visible: bool) -> tauri::Result<()> {
    let Some(w) = app.get_webview_window(WIDGET) else { return Ok(()) };
    if visible {
        w.show()?;
        w.set_focus()?;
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

/// Opciones de línea de comandos (sirven para accesos directos):
/// `--panel` abre el panel de la bandeja y `--settings` los Ajustes.
/// Devuelve si alguna se ha atendido.
pub fn handle_args<R: Runtime>(app: &AppHandle<R>, args: &[String]) -> bool {
    let has = |flag: &str| args.iter().any(|a| a == flag);
    if has("--settings") {
        let _ = open_settings(app);
    }
    if has("--panel") {
        // Sin clic no hay icono de referencia: se ancla a la esquina inferior derecha.
        if let Some(work) = app.primary_monitor().ok().flatten().map(|m| work_rect(&m)) {
            let corner = Rect { x: work.x + work.w - 2, y: work.y + work.h - 2, w: 1, h: 1 };
            let _ = toggle_tray_panel(app, corner);
        }
    }
    has("--settings") || has("--panel")
}

/// Clic izquierdo en el icono: abre o cierra el panel anclado al icono.
pub fn toggle_tray_panel<R: Runtime>(app: &AppHandle<R>, icon: Rect) -> tauri::Result<()> {
    let Some(panel) = app.get_webview_window(TRAY) else { return Ok(()) };
    let shared = shared(app);
    if panel.is_visible()? {
        return panel.hide();
    }
    let just_hidden = shared.tray_hidden_at.lock().expect("tray").is_some_and(|t| t.elapsed() < REOPEN_GUARD);
    if just_hidden {
        return Ok(());
    }
    *shared.tray_anchor.lock().expect("tray") = Some(icon);
    place_tray_panel(&panel)?;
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
    let Some(work) = work_area_at(app, icon.x + icon.w / 2, icon.y + icon.h / 2) else { return Ok(()) };
    let size = panel.outer_size()?;
    let margin = (MARGIN * panel.scale_factor()?) as i32;
    let (x, y) = popup_origin(icon, (size.width as i32, size.height as i32), work, margin);
    panel.set_position(PhysicalPosition::new(x, y))
}

/// Ajusta la ventana al tamaño de su contenido (px lógicos) sin sacarla de la pantalla.
pub fn fit<R: Runtime>(window: &WebviewWindow<R>, width: f64, height: f64) -> tauri::Result<()> {
    window.set_size(tauri::LogicalSize::new(width.ceil(), height.ceil()))?;
    if window.label() == TRAY {
        return place_tray_panel(window);
    }
    let pos = window.outer_position()?;
    let size = window.outer_size()?;
    if let Some(work) = work_area_at(window.app_handle(), pos.x, pos.y) {
        let (x, y) = clamp_into((pos.x, pos.y), (size.width as i32, size.height as i32), work);
        if (x, y) != (pos.x, pos.y) {
            window.set_position(PhysicalPosition::new(x, y))?;
        }
    }
    Ok(())
}

/// Aspecto que pone Windows: desenfoque del escritorio, sombra, esquinas y "siempre visible".
/// Solo toca DWM cuando el valor cambia: cada llamada a set_effects/set_shadow
/// rehace la composición de la ventana.
pub fn apply_appearance<R: Runtime>(window: &WebviewWindow<R>, blur: bool, shadow: bool, radius: u32, pinned: bool) -> tauri::Result<()> {
    let shared = shared(window.app_handle());
    let wanted = Appearance { blur, shadow, radius, pinned };
    let previous = shared.appearance.lock().expect("appearance").insert(window.label().to_string(), wanted);
    let changed = |f: fn(&Appearance) -> bool| previous.as_ref().map_or(true, |p| f(p) != f(&wanted));
    if changed(|a| a.blur) && (blur || previous.is_some()) {
        platform::set_acrylic(window, blur);
    }
    if changed(|a| a.shadow) && (shadow || previous.is_some()) {
        window.set_shadow(shadow)?;
    }
    if previous.map_or(true, |p| p.radius != radius) {
        platform::style_corners(window, radius);
    }
    if window.label() == WIDGET {
        window.set_always_on_top(pinned)?;
    }
    Ok(())
}

/// Guarda la posición del widget cuando deja de moverse (evita escribir en cada píxel).
pub fn widget_moved<R: Runtime>(app: &AppHandle<R>, pos: PhysicalPosition<i32>) {
    let shared = shared(app);
    let generation = {
        let mut g = shared.move_generation.lock().expect("move");
        *g += 1;
        *g
    };
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(600)).await;
        if *shared.move_generation.lock().expect("move") == generation {
            let _ = shared.window_state.update(json!({ "x": pos.x, "y": pos.y }));
        }
    });
}
