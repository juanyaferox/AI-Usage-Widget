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
use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

fn main() {
    tauri::Builder::default()
        // Debe ir primero: una segunda instancia solo trae el widget al frente.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !windows::handle_args(app, &args) {
                let _ = windows::set_widget_visible(app, true);
            }
        }))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            let shared = Arc::new(Shared::new(&config_dir));
            app.manage(shared.clone());
            let handle = app.handle().clone();
            platform::register_notifications(&handle);
            tray::create(&handle)?;
            windows::create_widget(&handle)?;
            windows::create_tray_panel(&handle)?;
            windows::handle_args(&handle, &std::env::args().collect::<Vec<_>>());
            tauri::async_runtime::spawn(poller::run_forever(handle, shared));
            Ok(())
        })
        .on_window_event(|window, event| match (window.label(), event) {
            (windows::TRAY, WindowEvent::Focused(false)) => windows::tray_panel_lost_focus(window),
            (windows::WIDGET, WindowEvent::Moved(pos)) => windows::widget_moved(window.app_handle(), *pos),
            // Cerrar el widget (Alt+F4) solo lo oculta; la app sigue en la bandeja.
            (windows::WIDGET | windows::TRAY, WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                let _ = window.hide();
            }
            _ => {}
        })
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
