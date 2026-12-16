//! Consulta periódica de cuotas: cada 2 minutos o cuando se pide a mano.
//! Es el único escritor de `Shared::usage`.
use crate::state::Shared;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use usage_core::fetcher::{fetch_command, run, SCRIPT};
use usage_core::snapshot::merge_stale;

pub const INTERVAL: Duration = Duration::from_secs(120);
const TIMEOUT: Duration = Duration::from_secs(90);

pub async fn run_forever(app: AppHandle, shared: Arc<Shared>) {
    loop {
        set_fetching(&app, &shared, true);
        let distro = shared.wsl_distro();
        let result = tauri::async_runtime::spawn_blocking(move || run(fetch_command(distro.as_deref()), SCRIPT, TIMEOUT)).await;
        {
            let mut usage = shared.usage.lock().expect("usage");
            match result {
                Ok(Ok(snapshot)) => {
                    usage.snapshot = Some(merge_stale(usage.snapshot.as_ref(), snapshot));
                    usage.error = None;
                }
                Ok(Err(e)) => usage.error = Some(e.to_string()),
                Err(e) => usage.error = Some(format!("Fallo interno al consultar: {e}")),
            }
            usage.fetching = false;
        }
        if let Some(e) = shared.usage().error {
            crate::log::write(&app, &format!("consulta: {e}"));
        }
        let _ = app.emit("usage", shared.usage());
        tokio::select! {
            _ = tokio::time::sleep(INTERVAL) => {}
            _ = shared.refresh.notified() => {}
        }
    }
}

fn set_fetching(app: &AppHandle, shared: &Shared, fetching: bool) {
    shared.usage.lock().expect("usage").fetching = fetching;
    let _ = app.emit("usage", shared.usage());
}
