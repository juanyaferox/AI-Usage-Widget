//! Icono de la bandeja: clic izquierdo abre el panel, clic derecho el menú.
use crate::state::Shared;
use crate::windows;
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime};
use usage_core::menu::MenuAction;
use usage_core::placement::Rect;

pub const ID: &str = "main";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let builder = TrayIconBuilder::with_id(ID)
        .tooltip("AI Usage")
        .menu(&build_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| on_menu(app, event.id.as_ref()))
        .on_tray_icon_event(|tray, event| on_icon_event(tray.app_handle(), event));
    let builder = match app.default_window_icon() {
        Some(icon) => builder.icon(icon.clone()),
        None => builder,
    };
    builder.build(app).map(|_| ())
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::new(app)?;
    for action in MenuAction::ALL {
        if action == MenuAction::Quit {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
        }
        menu.append(&MenuItem::with_id(app, action.label(), action.label(), true, None::<&str>)?)?;
    }
    Ok(menu)
}

fn on_menu<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let _ = match MenuAction::from_label(id) {
        Some(MenuAction::ToggleWidget) => windows::toggle_widget(app),
        Some(MenuAction::Refresh) => Ok(app.state::<Arc<Shared>>().refresh.notify_one()),
        Some(MenuAction::Settings) => windows::open_settings(app),
        Some(MenuAction::Quit) => Ok(app.exit(0)),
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
