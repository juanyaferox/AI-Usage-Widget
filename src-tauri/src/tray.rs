//! Icono de la bandeja: clic izquierdo abre el panel, clic derecho el menú.
use crate::state::Shared;
use crate::windows;
use std::sync::Arc;
use tauri::menu::{Menu, MenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime};
use usage_core::menu::MenuAction;
use usage_core::placement::Rect;

pub const ID: &str = "main";

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let builder = TrayIconBuilder::with_id(ID)
        .tooltip("AI Usage")
        .menu(&build_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let app = app.clone();
            let id = event.id.as_ref().to_owned();
            tauri::async_runtime::spawn(async move { on_menu(&app, &id) });
        })
        .on_tray_icon_event(|tray, event| on_icon_event(tray.app_handle(), event));
    let builder = match app.default_window_icon() {
        Some(icon) => builder.icon(icon.clone()),
        None => builder,
    };
    builder.build(app).map(|_| ())
}

/// Menú contextual: las acciones en su orden, con un separador antes de Salir.
/// El id de cada elemento es su etiqueta (ver `on_menu`).
fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let [toggle, refresh, settings, quit] = MenuAction::ALL;
    MenuBuilder::new(app)
        .text(toggle.label(), toggle.label())
        .text(refresh.label(), refresh.label())
        .text(settings.label(), settings.label())
        .separator()
        .text(quit.label(), quit.label())
        .build()
}

/// Elemento del menú contextual elegido (su id es la etiqueta).
pub fn on_menu<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let _ = match MenuAction::from_label(id) {
        Some(MenuAction::ToggleWidget) => windows::toggle_widget(app),
        Some(MenuAction::Refresh) => Ok(app.state::<Arc<Shared>>().refresh.notify_one()),
        Some(MenuAction::Settings) => windows::open_settings(app),
        Some(MenuAction::Quit) => Ok(crate::commands::quit(app.clone())),
        None => Ok(()),
    };
}

fn on_icon_event<R: Runtime>(app: &AppHandle<R>, event: TrayIconEvent) {
    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, rect, .. } = event {
        let _ = windows::toggle_tray_panel(app, icon_rect(rect));
    }
}

/// En Windows el rectángulo del icono ya viene en px físicos.
fn icon_rect(rect: tauri::Rect) -> Rect {
    let pos = rect.position.to_physical::<i32>(1.0);
    let size = rect.size.to_physical::<i32>(1.0);
    Rect { x: pos.x, y: pos.y, w: size.width, h: size.height }
}
