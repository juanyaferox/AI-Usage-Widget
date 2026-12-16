//! Detalles nativos de Windows que Tauri no expone.
use tauri::{Runtime, WebviewWindow};

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
        DWMWCP_ROUND, DWMWCP_ROUNDSMALL,
    };
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegGetValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
        REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_DWORD,
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Registra el AppUserModelID para que los avisos muestren nombre e icono propios.
    pub fn register_app_id(app_id: &str, display_name: &str, icon: &str) {
        let key_path = wide(&format!("Software\\Classes\\AppUserModelId\\{app_id}"));
        let mut key: HKEY = std::ptr::null_mut();
        // SAFETY: cadenas UTF-16 terminadas en NUL; la clave se cierra al final.
        unsafe {
            let status = RegCreateKeyExW(
                HKEY_CURRENT_USER,
                key_path.as_ptr(),
                0,
                std::ptr::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_SET_VALUE,
                std::ptr::null(),
                &mut key,
                std::ptr::null_mut(),
            );
            if status != 0 {
                return;
            }
            for (name, value) in [("DisplayName", display_name), ("IconUri", icon)] {
                let name = wide(name);
                let value = wide(value);
                RegSetValueExW(key, name.as_ptr(), 0, REG_SZ, value.as_ptr() as *const u8, (value.len() * 2) as u32);
            }
            RegCloseKey(key);
        }
    }

    fn set_attr(hwnd: *mut c_void, attr: i32, value: u32) {
        // SAFETY: hwnd viene de una ventana viva de Tauri y el valor es un DWORD.
        unsafe {
            DwmSetWindowAttribute(hwnd, attr as u32, &value as *const u32 as *const c_void, 4);
        }
    }

    /// Windows 11 recorta la ventana (y su desenfoque) con esquinas de 0, 4 u 8 px.
    pub fn style_corners(hwnd: *mut c_void, radius: u32) {
        let pref = match radius {
            0 => DWMWCP_DONOTROUND,
            1..=6 => DWMWCP_ROUNDSMALL,
            _ => DWMWCP_ROUND,
        };
        set_attr(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, pref as u32);
        set_attr(hwnd, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
    }

    pub fn taskbar_is_light() -> bool {
        let key: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0".encode_utf16().collect();
        let name: Vec<u16> = "SystemUsesLightTheme\0".encode_utf16().collect();
        let mut value: u32 = 0;
        let mut size: u32 = 4;
        // SAFETY: cadenas terminadas en NUL y búfer de 4 bytes para un REG_DWORD.
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                name.as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                &mut value as *mut u32 as *mut c_void,
                &mut size,
            )
        };
        status == 0 && value == 1
    }
}

#[cfg(windows)]
pub fn style_corners<R: Runtime>(window: &WebviewWindow<R>, radius: u32) {
    if let Ok(hwnd) = window.hwnd() {
        imp::style_corners(hwnd.0 as _, radius);
    }
}

#[cfg(windows)]
pub fn taskbar_is_light() -> bool {
    imp::taskbar_is_light()
}

/// Deja el icono en la carpeta de datos y registra el AppUserModelID (idempotente).
#[cfg(windows)]
pub fn register_notifications<R: Runtime>(app: &tauri::AppHandle<R>) {
    use tauri::Manager;
    let Ok(dir) = app.path().app_local_data_dir() else { return };
    let icon = dir.join("icon.png");
    if std::fs::create_dir_all(&dir).is_ok() && std::fs::write(&icon, include_bytes!("../icons/128x128.png")).is_ok() {
        imp::register_app_id(&app.config().identifier, "AI Usage", &icon.to_string_lossy());
    }
}

#[cfg(not(windows))]
pub fn register_notifications<R: Runtime>(_app: &tauri::AppHandle<R>) {}

#[cfg(not(windows))]
pub fn style_corners<R: Runtime>(_window: &WebviewWindow<R>, _radius: u32) {}

#[cfg(not(windows))]
pub fn taskbar_is_light() -> bool {
    false
}
