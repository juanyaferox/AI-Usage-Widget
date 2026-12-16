//! Consulta periódica de cuotas: cada 2 minutos o cuando se pide a mano.
//! Es el único escritor de `Shared::usage`.
use crate::state::Shared;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use usage_core::fetcher::{fetch_command, run, SCRIPT};
use usage_core::snapshot::Snapshot;

pub const INTERVAL: Duration = Duration::from_secs(120);
const TIMEOUT: Duration = Duration::from_secs(90);

pub async fn run_forever(app: AppHandle, shared: Arc<Shared>) {
    loop {
        set_fetching(&app, &shared);
        let result = fetch(shared.wsl_distro()).await;
        if let Err(why) = &result {
            crate::log::write(&app, &format!("consulta: {why}"));
        }
        shared.usage.lock().expect("usage").finish(result);
        let _ = app.emit("usage", shared.usage());
        tokio::select! {
            _ = tokio::time::sleep(INTERVAL) => {}
            _ = shared.refresh.notified() => {}
        }
    }
}

/// Una consulta en un hilo aparte (lanza procesos y espera); el error, ya en texto.
async fn fetch(distro: Option<String>) -> Result<Snapshot, String> {
    tauri::async_runtime::spawn_blocking(move || run(fetch_command(distro.as_deref()), SCRIPT, TIMEOUT))
        .await
        .map_err(|e| format!("Fallo interno al consultar: {e}"))?
        .map_err(|e| e.to_string())
}

fn set_fetching(app: &AppHandle, shared: &Shared) {
    shared.usage.lock().expect("usage").fetching = true;
    let _ = app.emit("usage", shared.usage());
}
