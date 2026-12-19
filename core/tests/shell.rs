//! Decisiones de las ventanas nativas, sin Tauri.
use serde_json::json;
use std::time::Duration;
use usage_core::appearance::{changes, Appearance, Changes};
use usage_core::launch::Launch;
use usage_core::menu::MenuAction;
use usage_core::panel::{on_icon_click, PanelClick, REOPEN_GUARD};
use usage_core::placement::{initial_widget_origin, Rect};
use usage_core::window_state::WidgetState;

const LOOK: Appearance = Appearance { blur: true, shadow: true, radius: 8, pinned: false };

#[test]
fn the_first_appearance_only_turns_on_what_is_needed() {
    assert_eq!(changes(None, LOOK), Changes { blur: Some(true), shadow: Some(true), corners: Some(8) });
    let plain = Appearance { blur: false, shadow: false, radius: 0, pinned: false };
    assert_eq!(changes(None, plain), Changes { blur: None, shadow: None, corners: Some(0) },
        "apagar lo que nunca se encendió rehace la composición y rompe la transparencia");
}

#[test]
fn later_appearances_only_touch_what_changed() {
    assert_eq!(changes(Some(LOOK), LOOK), Changes::default());
    assert_eq!(changes(Some(LOOK), Appearance { blur: false, ..LOOK }), Changes { blur: Some(false), ..Changes::default() });
    assert_eq!(changes(Some(LOOK), Appearance { shadow: false, ..LOOK }), Changes { shadow: Some(false), ..Changes::default() });
    assert_eq!(changes(Some(LOOK), Appearance { radius: 4, ..LOOK }), Changes { corners: Some(4), ..Changes::default() });
    assert_eq!(changes(Some(LOOK), Appearance { pinned: true, ..LOOK }), Changes::default(), "fijar no es DWM");
}

#[test]
fn clicking_the_tray_icon_toggles_the_panel() {
    assert_eq!(on_icon_click(true, None), PanelClick::Hide);
    assert_eq!(on_icon_click(false, None), PanelClick::Show);
    assert_eq!(on_icon_click(false, Some(REOPEN_GUARD + Duration::from_millis(1))), PanelClick::Show);
}

#[test]
fn the_click_that_closed_the_panel_by_stealing_focus_does_not_reopen_it() {
    assert_eq!(on_icon_click(false, Some(Duration::from_millis(50))), PanelClick::Ignore);
    assert_eq!(on_icon_click(false, Some(REOPEN_GUARD)), PanelClick::Show);
}

#[test]
fn launch_options_open_the_panel_or_the_settings() {
    let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    assert_eq!(Launch::from_args(&args(&["AIUsage.exe"])), Launch { settings: false, panel: false });
    assert_eq!(Launch::from_args(&args(&["AIUsage.exe", "--panel"])), Launch { settings: false, panel: true });
    assert_eq!(Launch::from_args(&args(&["x", "--settings", "--autostart"])), Launch { settings: true, panel: false });
    assert!(!Launch::from_args(&args(&["x", "--autostart"])).any());
    assert!(Launch::from_args(&args(&["x", "--panel"])).any());
    assert!(Launch::from_args(&args(&["x", "--settings"])).any());
}

#[test]
fn every_menu_entry_is_found_by_its_label() {
    assert_eq!(MenuAction::ALL.map(MenuAction::label), ["Mostrar u ocultar widget", "Actualizar ahora", "Ajustes", "Salir"]);
    for action in MenuAction::ALL {
        assert_eq!(MenuAction::from_label(action.label()), Some(action));
    }
    assert_eq!(MenuAction::from_label("otra"), None);
}

#[test]
fn widget_state_is_read_with_defaults() {
    assert_eq!(WidgetState::from_json(&json!({})), WidgetState { position: None, visible: true, docked_right: false });
    assert_eq!(
        WidgetState::from_json(&json!({"x": 10, "y": -20, "visible": false, "dockedRight": true})),
        WidgetState { position: Some((10, -20)), visible: false, docked_right: true }
    );
    assert_eq!(WidgetState::from_json(&json!({"x": 10})).position, None, "sin y no hay posición");
    assert_eq!(
        WidgetState::from_json(&json!({"x": "a", "y": 1, "visible": "no", "dockedRight": "sí"})),
        WidgetState { position: None, visible: true, docked_right: false }
    );
}

#[test]
fn the_widget_starts_top_right_or_where_it_was_left() {
    let work = Rect { x: 0, y: 0, w: 2560, h: 1440 };
    assert_eq!(initial_widget_origin(None, (425, 400), work, 30), (2105, 30));
    assert_eq!(initial_widget_origin(Some((100, 200)), (425, 400), work, 30), (100, 200));
    assert_eq!(initial_widget_origin(Some((5000, -50)), (425, 400), work, 30), (2135, 0));
}
