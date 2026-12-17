//! Comandos que invoca la UI.
use crate::state::{Shared, UsageState};
use crate::{platform, windows};
use serde_json::Value;
use std::sync::Arc;
use tauri::image::Image;
use tauri::{AppHandle, Emitter, Runtime, State, WebviewWindow};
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
pub fn update_settings<R: Runtime>(app: AppHandle<R>, state: State<'_, Arc<Shared>>, patch: Value) -> CmdResult<Value> {
    let distro_changed = patch.get("wslDistro").is_some();
    let settings = state.settings.update(patch).map_err(err)?;
    app.emit("settings", &settings).map_err(err)?;
    if distro_changed {
        state.refresh.notify_one();
    }
    Ok(settings)
}

#[tauri::command]
pub fn fit_window<R: Runtime>(window: WebviewWindow<R>, width: f64, height: f64) -> CmdResult<()> {
    windows::fit(&window, width, height).map_err(err)
}

#[tauri::command]
pub fn apply_appearance<R: Runtime>(window: WebviewWindow<R>, blur: bool, shadow: bool, radius: u32, pinned: bool) -> CmdResult<()> {
    windows::apply_appearance(&window, Appearance { blur, shadow, radius, pinned }).map_err(err)
}

#[tauri::command]
pub fn widget_ready<R: Runtime>(app: AppHandle<R>) -> CmdResult<()> {
    windows::widget_ready(&app).map_err(err)
}

/// Icono de la bandeja pintado por la UI (icono elegido + punto rojo) y su tooltip.
#[tauri::command]
pub fn set_tray<R: Runtime>(app: AppHandle<R>, rgba: Vec<u8>, width: u32, height: u32, tooltip: String) -> CmdResult<()> {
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
pub fn notify<R: Runtime>(app: AppHandle<R>, title: String, body: String) -> CmdResult<()> {
    app.notification().builder().title(title).body(body).show().map_err(err)
}

#[tauri::command]
pub fn get_autostart<R: Runtime>(app: AppHandle<R>) -> CmdResult<bool> {
    app.autolaunch().is_enabled().map_err(err)
}

#[tauri::command]
pub fn set_autostart<R: Runtime>(app: AppHandle<R>, enabled: bool) -> CmdResult<bool> {
    let launcher = app.autolaunch();
    if enabled { launcher.enable() } else { launcher.disable() }.map_err(err)?;
    launcher.is_enabled().map_err(err)
}

/// `async` para crear la ventana fuera del hilo de WebView2 (síncrono bloquea en Windows).
#[tauri::command]
pub async fn open_settings<R: Runtime>(app: AppHandle<R>) -> CmdResult<()> {
    windows::open_settings(&app).map_err(err)
}

#[tauri::command]
pub fn toggle_widget<R: Runtime>(app: AppHandle<R>) -> CmdResult<()> {
    windows::toggle_widget(&app).map_err(err)
}

#[tauri::command]
pub fn hide_window<R: Runtime>(window: WebviewWindow<R>) -> CmdResult<()> {
    window.hide().map_err(err)
}

#[tauri::command]
pub fn quit<R: Runtime>(app: AppHandle<R>) {
    app.exit(0);
}

/// Errores de la UI (no hay devtools en release).
#[tauri::command]
pub fn log_ui<R: Runtime>(state: State<'_, Arc<Shared>>, window: WebviewWindow<R>, message: String) {
    crate::log::append(&state.log_dir, &format!("ui/{}: {message}", window.label()));
}
