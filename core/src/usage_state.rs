//! Lo que ven las ventanas: último snapshot válido, último error global y si
//! hay una consulta en curso.
use crate::snapshot::{merge_stale, Snapshot};
use serde::Serialize;

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct UsageState {
    pub snapshot: Option<Snapshot>,
    pub error: Option<String>,
    pub fetching: bool,
}

impl UsageState {
    /// Registra el resultado de una consulta: un fallo no borra los datos que ya había.
    pub fn finish(&mut self, result: Result<Snapshot, String>) {
        match result {
            Ok(next) => {
                self.snapshot = Some(merge_stale(self.snapshot.as_ref(), next));
                self.error = None;
            }
            Err(why) => self.error = Some(why),
        }
        self.fetching = false;
    }
}
