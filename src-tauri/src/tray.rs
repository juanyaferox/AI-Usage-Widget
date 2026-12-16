//! Icono de la bandeja: clic izquierdo abre el panel, clic derecho el menú.
use crate::state::Shared;
use crate::windows;
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use usage_core::placement::Rect;

pub const ID: &str = "main";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "widget", "Mostrar u ocultar widget", true, None::<&str>)?,
            &MenuItem::with_id(app, "refresh", "Actualizar ahora", true, None::<&str>)?,
            &MenuItem::with_id(app, "settings", "Ajustes", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?,
        ],
    )?;
    let mut builder = TrayIconBuilder::with_id(ID)
        .tooltip("AI Usage")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let _ = match event.id.as_ref() {
                "widget" => windows::toggle_widget(app),
                "refresh" => {
                    app.state::<Arc<Shared>>().refresh.notify_one();
                    Ok(())
                }
                "settings" => windows::open_settings(app),
                "quit" => {
                    app.exit(0);
                    Ok(())
                }
                _ => Ok(()),
            };
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, rect, .. } = event {
                let pos = rect.position.to_physical::<i32>(1.0);
                let size = rect.size.to_physical::<i32>(1.0);
                let icon = Rect { x: pos.x, y: pos.y, w: size.width, h: size.height };
                let _ = windows::toggle_tray_panel(tray.app_handle(), icon);
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
