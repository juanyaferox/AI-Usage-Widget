//! La app tal como la ven la UI y Windows: comandos por IPC, menú de la bandeja,
//! argumentos de arranque, eventos de ventana y el poller. Usa el runtime
//! simulado de Tauri y una carpeta temporal (no toca los ajustes reales).
use ai_usage::state::Shared;
use ai_usage::{poller, tray, windows};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{App, Listener, Manager, PhysicalPosition, WebviewWindow, WindowEvent};
use usage_core::launch::Launch;
use usage_core::snapshot::parse_output;

const SNAPSHOT: &str = r#"{"fetched_at":"2026-12-16T14:00:00Z","providers":[{"id":"claude","name":"Claude","plan":"pro","error":null,"groups":[{"id":"claude","name":null,"buckets":[{"id":"claude-5h","window":"5h","remaining":61.0,"resets_at":null}]}]}]}"#;

/// Origen de las páginas propias de la app (las peticiones de otro origen se rechazan).
const LOCAL_ORIGIN: &str = if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" };

struct Harness {
    app: App<MockRuntime>,
    widget: WebviewWindow<MockRuntime>,
    shared: Arc<Shared>,
    dir: tempfile::TempDir,
}

impl Harness {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let shared = Arc::new(Shared::new(&dir.path().join("config"), &dir.path().join("logs")));
        let app = mock_builder()
            .manage(shared.clone())
            .invoke_handler(ai_usage::handlers())
            .build(mock_context(noop_assets()))
            .unwrap();
        // La misma función que usa la app al arrancar.
        let widget = windows::create_widget(app.handle()).unwrap();
        Self { app, widget, shared, dir }
    }

    /// Llama a un comando como lo hace la UI (`invoke(cmd, args)`).
    fn invoke(&self, cmd: &str, args: Value) -> Result<Value, Value> {
        let request = InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: LOCAL_ORIGIN.parse().unwrap(),
            body: InvokeBody::Json(args),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.into(),
        };
        get_ipc_response(&self.widget, request).map(|body| body.deserialize::<Value>().unwrap())
    }

    /// Recoge las cargas de un evento emitido a las ventanas.
    fn events(&self, name: &str) -> Arc<Mutex<Vec<Value>>> {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = seen.clone();
        self.app.listen_any(name, move |e| sink.lock().unwrap().push(serde_json::from_str(e.payload()).unwrap()));
        seen
    }

    fn config_file(&self, name: &str) -> Value {
        let text = std::fs::read_to_string(self.dir.path().join("config").join(name)).unwrap_or_else(|_| "{}".into());
        serde_json::from_str(&text).unwrap()
    }

    fn log(&self) -> String {
        std::fs::read_to_string(self.log_path()).unwrap_or_default()
    }

    fn log_path(&self) -> PathBuf {
        self.dir.path().join("logs").join(ai_usage::log::FILE)
    }

    /// Si el poller fue despertado (consume el aviso pendiente).
    fn refresh_requested(&self) -> bool {
        tauri::async_runtime::block_on(async {
            tokio::time::timeout(Duration::from_millis(50), self.shared.refresh.notified()).await.is_ok()
        })
    }
}

#[test]
fn the_app_creates_its_widget_and_tray_panel() {
    let h = Harness::new();
    assert_eq!(h.widget.label(), windows::WIDGET);
    windows::create_tray_panel(h.app.handle()).unwrap();
    let mut labels: Vec<String> = h.app.webview_windows().into_keys().collect();
    labels.sort();
    assert_eq!(labels, [windows::TRAY, windows::WIDGET]);
}

#[test]
fn settings_are_merged_saved_and_sent_to_every_window() {
    let h = Harness::new();
    let broadcast = h.events("settings");
    h.invoke("update_settings", json!({"patch": {"theme": "claro", "colors": {"claude": "#111111"}}})).unwrap();
    let merged = h.invoke("update_settings", json!({"patch": {"colors": {"pool": "#222222"}}})).unwrap();
    let expected = json!({"theme": "claro", "colors": {"claude": "#111111", "pool": "#222222"}});
    assert_eq!(merged, expected);
    assert_eq!(h.invoke("get_settings", json!({})).unwrap(), expected);
    assert_eq!(h.config_file("settings.json"), expected, "guardado en disco");
    assert_eq!(broadcast.lock().unwrap().last(), Some(&expected));
    assert_eq!(broadcast.lock().unwrap().len(), 2);
}

#[test]
fn choosing_a_wsl_distro_refreshes_right_away() {
    let h = Harness::new();
    h.invoke("update_settings", json!({"patch": {"theme": "claro"}})).unwrap();
    assert!(!h.refresh_requested(), "otros ajustes no consultan de nuevo");
    h.invoke("update_settings", json!({"patch": {"wslDistro": "Ubuntu-24.04"}})).unwrap();
    assert!(h.refresh_requested());
    assert_eq!(h.shared.wsl_distro().as_deref(), Some("Ubuntu-24.04"));
    h.invoke("update_settings", json!({"patch": {"wslDistro": "   "}})).unwrap();
    assert_eq!(h.shared.wsl_distro(), None, "vacío = distro por defecto");
}

#[test]
fn the_refresh_button_wakes_the_poller() {
    let h = Harness::new();
    assert!(!h.refresh_requested());
    h.invoke("refresh_usage", json!({})).unwrap();
    assert!(h.refresh_requested());
}

#[test]
fn usage_reaches_the_ui_with_the_shape_it_expects() {
    let h = Harness::new();
    assert_eq!(h.invoke("get_usage", json!({})).unwrap(), json!({"snapshot": null, "error": null, "fetching": false}));
}

#[test]
fn a_poll_announces_itself_and_publishes_the_new_quotas() {
    let h = Harness::new();
    let published = h.events("usage");
    let snapshot = parse_output(SNAPSHOT.as_bytes()).unwrap();
    tauri::async_runtime::block_on(poller::poll_once(h.app.handle(), &h.shared, async { Ok(snapshot) }));
    let events = published.lock().unwrap().clone();
    assert_eq!(events.len(), 2);
    assert_eq!(events[0]["fetching"], true);
    assert_eq!(events[1]["fetching"], false);
    assert_eq!(events[1]["snapshot"]["providers"][0]["groups"][0]["buckets"][0]["remaining"], 61.0);
    assert_eq!(h.invoke("get_usage", json!({})).unwrap(), events[1]);
}

#[test]
fn a_failed_poll_is_logged_and_keeps_the_last_quotas() {
    let h = Harness::new();
    let snapshot = parse_output(SNAPSHOT.as_bytes()).unwrap();
    tauri::async_runtime::block_on(poller::poll_once(h.app.handle(), &h.shared, async { Ok(snapshot) }));
    tauri::async_runtime::block_on(poller::poll_once(h.app.handle(), &h.shared, async { Err("WSL no respondió".to_string()) }));
    let usage = h.invoke("get_usage", json!({})).unwrap();
    assert_eq!(usage["error"], "WSL no respondió");
    assert_eq!(usage["snapshot"]["fetched_at"], "2026-12-16T14:00:00Z");
    assert!(h.log().contains("] consulta: WSL no respondió\n"), "{}", h.log());
}

#[test]
fn ui_errors_are_written_to_the_log_with_their_window() {
    let h = Harness::new();
    h.invoke("log_ui", json!({"message": "widget.js: boom"})).unwrap();
    let log = h.log();
    assert!(log.starts_with('['), "{log}");
    assert!(log.ends_with("] ui/widget: widget.js: boom\n"), "{log}");
}

#[test]
fn the_log_is_set_aside_when_it_grows_too_big() {
    let h = Harness::new();
    let dir = h.dir.path().join("logs");
    ai_usage::log::append(&dir, "primera");
    std::fs::write(h.log_path(), vec![b'x'; ai_usage::log::MAX_BYTES as usize + 1]).unwrap();
    ai_usage::log::append(&dir, "nueva");
    assert!(h.log().ends_with("] nueva\n") && h.log().len() < 64, "empieza un log nuevo");
    assert_eq!(std::fs::metadata(dir.join(ai_usage::log::OLD_FILE)).unwrap().len(), ai_usage::log::MAX_BYTES + 1);
    ai_usage::log::append(&dir, "otra");
    assert!(h.log().contains("] nueva\n["), "un log pequeño no se aparta");
}

#[test]
fn the_tray_icon_must_have_one_rgba_pixel_per_square() {
    let h = Harness::new();
    let wrong = h.invoke("set_tray", json!({"rgba": [1, 2, 3], "width": 2, "height": 2, "tooltip": "x"}));
    assert_eq!(wrong, Err(json!("icono de 2x2 con 3 bytes")));
    let no_tray = h.invoke("set_tray", json!({"rgba": vec![0; 16], "width": 2, "height": 2, "tooltip": "x"}));
    assert_eq!(no_tray, Err(json!("bandeja no creada")));
}

#[test]
fn hiding_the_widget_is_remembered_for_the_next_start() {
    let h = Harness::new();
    // El runtime simulado siempre dice que la ventana está visible: alternar la oculta.
    h.invoke("toggle_widget", json!({})).unwrap();
    assert_eq!(h.config_file("window-state.json"), json!({"visible": false}));
    windows::set_widget_visible(h.app.handle(), true).unwrap();
    assert_eq!(h.config_file("window-state.json"), json!({"visible": true}));
}

#[test]
fn the_settings_window_opens_once_and_reopens_after_closing() {
    let h = Harness::new();
    assert!(h.app.get_webview_window(windows::SETTINGS).is_none());
    // Debe ser `async` (fuera del hilo de WebView2) para no bloquearse en Windows.
    tauri::async_runtime::block_on(ai_usage::commands::open_settings(h.app.handle().clone())).unwrap();
    h.invoke("open_settings", json!({})).unwrap();
    let labels: Vec<String> = h.app.webview_windows().into_keys().collect();
    assert_eq!(labels.iter().filter(|l| *l == windows::SETTINGS).count(), 1);
    h.app.get_webview_window(windows::SETTINGS).unwrap().close().unwrap();
    assert!(h.app.get_webview_window(windows::WIDGET).is_some(), "cerrar Ajustes no cierra el widget");
    h.invoke("open_settings", json!({})).unwrap();
    assert!(h.app.get_webview_window(windows::SETTINGS).is_some());
}

#[test]
fn launch_options_open_the_requested_window() {
    let h = Harness::new();
    assert!(!windows::handle_launch(h.app.handle(), Launch { settings: false, panel: false }));
    assert!(h.app.get_webview_window(windows::SETTINGS).is_none());
    assert!(windows::handle_launch(h.app.handle(), Launch { settings: true, panel: false }));
    assert!(h.app.get_webview_window(windows::SETTINGS).is_some());
}

#[test]
fn the_tray_menu_runs_each_action() {
    let h = Harness::new();
    tray::on_menu(h.app.handle(), "Actualizar ahora");
    assert!(h.refresh_requested());
    tray::on_menu(h.app.handle(), "Ajustes");
    assert!(h.app.get_webview_window(windows::SETTINGS).is_some());
    tray::on_menu(h.app.handle(), "Mostrar u ocultar widget");
    assert_eq!(h.config_file("window-state.json"), json!({"visible": false}));
    tray::on_menu(h.app.handle(), "Otra cosa");
    assert!(!h.refresh_requested());
}

#[test]
fn the_widget_position_is_saved_once_it_stops_moving() {
    let h = Harness::new();
    let window = h.widget.as_ref().window();
    windows::on_window_event(&window, &WindowEvent::Moved(PhysicalPosition::new(10, 20)));
    windows::on_window_event(&window, &WindowEvent::Moved(PhysicalPosition::new(300, 40)));
    assert_eq!(h.config_file("window-state.json"), json!({}), "aún moviéndose");
    std::thread::sleep(Duration::from_millis(900));
    assert_eq!(h.config_file("window-state.json"), json!({"x": 300, "y": 40}));
}

#[test]
fn the_tray_panel_hides_when_it_loses_focus_and_remembers_when() {
    let h = Harness::new();
    let panel = windows::create_tray_panel(h.app.handle()).unwrap();
    assert!(h.shared.tray_hidden_at.lock().unwrap().is_none());
    windows::on_window_event(&panel.as_ref().window(), &WindowEvent::Focused(false));
    assert!(h.shared.tray_hidden_at.lock().unwrap().is_some());
    windows::on_window_event(&h.widget.as_ref().window(), &WindowEvent::Focused(false));
    assert_eq!(h.config_file("window-state.json"), json!({}), "el widget no reacciona al foco");
}

#[test]
fn each_window_remembers_the_look_applied_to_it() {
    use usage_core::appearance::Appearance;
    let h = Harness::new();
    h.invoke("apply_appearance", json!({"blur": true, "shadow": false, "radius": 8, "pinned": true})).unwrap();
    let applied = h.shared.appearance.lock().unwrap().get(windows::WIDGET).copied();
    assert_eq!(applied, Some(Appearance { blur: true, shadow: false, radius: 8, pinned: true }));
    h.invoke("apply_appearance", json!({"blur": false, "shadow": false, "radius": 4, "pinned": false})).unwrap();
    let applied = h.shared.appearance.lock().unwrap().get(windows::WIDGET).copied();
    assert_eq!(applied, Some(Appearance { blur: false, shadow: false, radius: 4, pinned: false }));
}
