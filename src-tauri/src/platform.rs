//! Detalles nativos de Windows que Tauri no expone.
use tauri::{Runtime, WebviewWindow};

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMSBT_NONE, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_SYSTEMBACKDROP_TYPE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND, DWMWCP_ROUNDSMALL,
    };
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegGetValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
        REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_DWORD,
    };

    use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

    #[repr(C)]
    struct AccentPolicy {
        state: u32,
        flags: u32,
        gradient: u32,
        animation: u32,
    }

    #[repr(C)]
    struct CompositionData {
        attribute: u32,
        data: *mut c_void,
        size: usize,
    }

    type SetWindowCompositionAttribute = unsafe extern "system" fn(*mut c_void, *mut CompositionData) -> i32;
    const WCA_ACCENT_POLICY: u32 = 19;
    const ACCENT_DISABLED: u32 = 0;
    const ACCENT_ENABLE_ACRYLICBLURBEHIND: u32 = 4;
    /// Tinte ABGR casi transparente: el color lo pone el panel en CSS; con alfa 0
    /// Windows dibuja el acrílico negro.
    const ACRYLIC_TINT: u32 = 0x0100_0000;

    /// Desenfoque acrílico del escritorio detrás de la ventana. A diferencia de los
    /// fondos de sistema de Windows 11, se mantiene aunque la ventana no tenga el foco.
    pub fn set_acrylic(hwnd: *mut c_void, enabled: bool) {
        let user32 = wide("user32.dll");
        // SAFETY: user32 ya está cargada; la firma es la documentada por la comunidad
        // para SetWindowCompositionAttribute y los datos viven durante la llamada.
        unsafe {
            let module = GetModuleHandleW(user32.as_ptr());
            let Some(proc) = GetProcAddress(module, b"SetWindowCompositionAttribute\0".as_ptr()) else { return };
            let set: SetWindowCompositionAttribute = std::mem::transmute(proc);
            let mut policy = AccentPolicy {
                state: if enabled { ACCENT_ENABLE_ACRYLICBLURBEHIND } else { ACCENT_DISABLED },
                flags: 0,
                gradient: ACRYLIC_TINT,
                animation: 0,
            };
            let mut data = CompositionData {
                attribute: WCA_ACCENT_POLICY,
                data: &mut policy as *mut AccentPolicy as *mut c_void,
                size: std::mem::size_of::<AccentPolicy>(),
            };
            set(hwnd, &mut data);
        }
    }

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

    /// Windows 11 recorta la ventana (y su desenfoque) con esquinas de 0, 4 u 8 px;
    /// la UI ya envía uno de esos radios (ver dwmRadius en ui/js/render.js).
    pub fn style_corners(hwnd: *mut c_void, radius: u32) {
        let pref = match radius {
            0 => DWMWCP_DONOTROUND,
            1..=4 => DWMWCP_ROUNDSMALL,
            _ => DWMWCP_ROUND,
        };
        set_attr(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, pref as u32);
        set_attr(hwnd, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
    }

    /// Windows 11 pinta un fondo de sistema (gris opaco) en las ventanas con
    /// WS_CAPTION, que tao conserva aunque no haya decoración. Sin él la ventana
    /// deja ver el escritorio donde la página es transparente.
    pub fn clear_backdrop(hwnd: *mut c_void) {
        set_attr(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE as u32);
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
pub fn clear_backdrop<R: Runtime>(window: &WebviewWindow<R>) {
    if let Ok(hwnd) = window.hwnd() {
        imp::clear_backdrop(hwnd.0 as _);
    }
}

#[cfg(windows)]
pub fn set_acrylic<R: Runtime>(window: &WebviewWindow<R>, enabled: bool) {
    if let Ok(hwnd) = window.hwnd() {
        imp::set_acrylic(hwnd.0 as _, enabled);
    }
}

#[cfg(not(windows))]
pub fn set_acrylic<R: Runtime>(_window: &WebviewWindow<R>, _enabled: bool) {}

#[cfg(not(windows))]
pub fn clear_backdrop<R: Runtime>(_window: &WebviewWindow<R>) {}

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
