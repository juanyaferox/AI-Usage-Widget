//! Consulta periódica de cuotas: cada 2 minutos o cuando se pide a mano.
//! Es el único escritor de `Shared::usage`.
use crate::state::Shared;
use std::sync::Arc;
use std::time::Duration;
use std::future::Future;
use tauri::{AppHandle, Emitter, Runtime};
use usage_core::fetcher::{fetch_command, run, SCRIPT};
use usage_core::snapshot::Snapshot;

pub const INTERVAL: Duration = Duration::from_secs(120);
const TIMEOUT: Duration = Duration::from_secs(90);

pub async fn run_forever<R: Runtime>(app: AppHandle<R>, shared: Arc<Shared>) {
    loop {
        poll_once(&app, &shared, fetch(shared.wsl_distro())).await;
        tokio::select! {
            _ = tokio::time::sleep(INTERVAL) => {}
            _ = shared.refresh.notified() => {}
        }
    }
}

/// Una consulta: avisa a las ventanas de que empieza, registra el resultado
/// (un fallo queda en el log y no borra los datos) y emite el estado nuevo.
pub async fn poll_once<R: Runtime>(app: &AppHandle<R>, shared: &Shared, fetch: impl Future<Output = Result<Snapshot, String>>) {
    shared.usage.lock().expect("usage").fetching = true;
    let _ = app.emit("usage", shared.usage());
    let result = fetch.await;
    if let Err(why) = &result {
        crate::log::append(&shared.log_dir, &format!("consulta: {why}"));
    }
    shared.usage.lock().expect("usage").finish(result);
    let _ = app.emit("usage", shared.usage());
}

/// Una consulta en un hilo aparte (lanza procesos y espera); el error, ya en texto.
async fn fetch(distro: Option<String>) -> Result<Snapshot, String> {
    tauri::async_runtime::spawn_blocking(move || run(fetch_command(distro.as_deref()), SCRIPT, TIMEOUT))
        .await
        .map_err(|e| format!("Fallo interno al consultar: {e}"))?
        .map_err(|e| e.to_string())
}
