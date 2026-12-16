//! Detalles nativos de Windows que Tauri no expone.
use tauri::{Runtime, WebviewWindow};

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
        DWMWCP_ROUND, DWMWCP_ROUNDSMALL,
    };
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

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

#[cfg(not(windows))]
pub fn style_corners<R: Runtime>(_window: &WebviewWindow<R>, _radius: u32) {}

#[cfg(not(windows))]
pub fn taskbar_is_light() -> bool {
    false
}
