//! Comandos que invoca la UI.
use crate::state::{Shared, UsageState};
use crate::{platform, windows};
use serde_json::Value;
use std::sync::Arc;
use tauri::image::Image;
use tauri::{AppHandle, Emitter, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_notification::NotificationExt as _;
use usage_core::appearance::Appearance;

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub fn get_usage(state: State<'_, Arc<Shared>>) -> UsageState {
    state.usage()
}

#[tauri::command]
pub fn refresh_usage(state: State<'_, Arc<Shared>>) {
    state.refresh.notify_one();
}

#[tauri::command]
pub fn get_settings(state: State<'_, Arc<Shared>>) -> Value {
    state.settings.get()
}

/// Fusiona un parche en los ajustes, los guarda y avisa a todas las ventanas.
#[tauri::command]
pub fn update_settings(app: AppHandle, state: State<'_, Arc<Shared>>, patch: Value) -> CmdResult<Value> {
    let distro_changed = patch.get("wslDistro").is_some();
    let settings = state.settings.update(patch).map_err(err)?;
    app.emit("settings", &settings).map_err(err)?;
    if distro_changed {
        state.refresh.notify_one();
    }
    Ok(settings)
}

#[tauri::command]
pub fn fit_window(window: WebviewWindow, width: f64, height: f64) -> CmdResult<()> {
    windows::fit(&window, width, height).map_err(err)
}

#[tauri::command]
pub fn apply_appearance(window: WebviewWindow, blur: bool, shadow: bool, radius: u32, pinned: bool) -> CmdResult<()> {
    windows::apply_appearance(&window, Appearance { blur, shadow, radius, pinned }).map_err(err)
}

#[tauri::command]
pub fn widget_ready(app: AppHandle) -> CmdResult<()> {
    windows::widget_ready(&app).map_err(err)
}

/// Icono de la bandeja pintado por la UI (icono elegido + punto rojo) y su tooltip.
#[tauri::command]
pub fn set_tray(app: AppHandle, rgba: Vec<u8>, width: u32, height: u32, tooltip: String) -> CmdResult<()> {
    if rgba.len() != (width * height * 4) as usize {
        return Err(format!("icono de {}x{} con {} bytes", width, height, rgba.len()));
    }
    let tray = app.tray_by_id(crate::tray::ID).ok_or("bandeja no creada")?;
    tray.set_icon(Some(Image::new_owned(rgba, width, height))).map_err(err)?;
    tray.set_tooltip(Some(tooltip)).map_err(err)
}

#[tauri::command]
pub fn taskbar_light() -> bool {
    platform::taskbar_is_light()
}

#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String) -> CmdResult<()> {
    app.notification().builder().title(title).body(body).show().map_err(err)
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> CmdResult<bool> {
    app.autolaunch().is_enabled().map_err(err)
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> CmdResult<bool> {
    let launcher = app.autolaunch();
    if enabled { launcher.enable() } else { launcher.disable() }.map_err(err)?;
    launcher.is_enabled().map_err(err)
}

#[tauri::command]
pub fn open_settings(app: AppHandle) -> CmdResult<()> {
    windows::open_settings(&app).map_err(err)
}

#[tauri::command]
pub fn toggle_widget(app: AppHandle) -> CmdResult<()> {
    windows::toggle_widget(&app).map_err(err)
}

#[tauri::command]
pub fn hide_window(window: WebviewWindow) -> CmdResult<()> {
    window.hide().map_err(err)
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

/// Errores de la UI (no hay devtools en release).
#[tauri::command]
pub fn log_ui(app: AppHandle, window: WebviewWindow, message: String) {
    crate::log::write(&app, &format!("ui/{}: {message}", window.label()));
}
