// Sin consola en Windows (en release).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod log;
mod platform;
mod poller;
mod state;
mod tray;
mod windows;

use state::Shared;
use std::sync::Arc;
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::MacosLauncher;
use usage_core::launch::Launch;

/// Una segunda instancia abre lo que pida (`--panel`, `--settings`) o trae el widget.
fn second_instance(app: &AppHandle, args: Vec<String>, _cwd: String) {
    if !windows::handle_launch(app, Launch::from_args(&args)) {
        let _ = windows::set_widget_visible(app, true);
    }
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let shared = Arc::new(Shared::new(&app.path().app_config_dir()?));
    app.manage(shared.clone());
    let handle = app.handle().clone();
    platform::register_notifications(&handle);
    tray::create(&handle)?;
    windows::create_widget(&handle)?;
    windows::create_tray_panel(&handle)?;
    windows::handle_launch(&handle, Launch::from_args(&std::env::args().collect::<Vec<_>>()));
    tauri::async_runtime::spawn(poller::run_forever(handle, shared));
    Ok(())
}

fn main() {
    tauri::Builder::default()
        // Debe ir primero: una segunda instancia solo trae el widget al frente.
        .plugin(tauri_plugin_single_instance::init(second_instance))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .plugin(tauri_plugin_notification::init())
        .setup(setup)
        .on_window_event(windows::on_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::get_usage,
            commands::refresh_usage,
            commands::get_settings,
            commands::update_settings,
            commands::fit_window,
            commands::apply_appearance,
            commands::widget_ready,
            commands::set_tray,
            commands::taskbar_light,
            commands::notify,
            commands::get_autostart,
            commands::set_autostart,
            commands::open_settings,
            commands::toggle_widget,
            commands::hide_window,
            commands::quit,
            commands::log_ui,
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar AI Usage");
}
