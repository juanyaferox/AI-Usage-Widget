//! Fichero JSON persistente con actualizaciones por parche (JSON Merge Patch, RFC 7396).
//!
//! Es el único escritor de su fichero: las ventanas envían parches y el
//! almacén los fusiona bajo un mutex, así dos ventanas no se pisan cambios.
use serde_json::{Map, Value};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct JsonStore {
    path: PathBuf,
    value: Mutex<Value>,
}

impl JsonStore {
    /// Abre el almacén; un fichero ausente o corrupto equivale a `{}`.
    pub fn open(path: impl AsRef<Path>) -> Self {
        let path = path.as_ref().to_path_buf();
        let value = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            .filter(Value::is_object)
            .unwrap_or_else(|| Value::Object(Map::new()));
        Self { path, value: Mutex::new(value) }
    }

    pub fn get(&self) -> Value {
        self.value.lock().expect("store envenenado").clone()
    }

    /// Fusiona `patch`, guarda de forma atómica y devuelve el estado completo.
    pub fn update(&self, patch: Value) -> io::Result<Value> {
        let mut value = self.value.lock().expect("store envenenado");
        let mut next = value.clone();
        merge_patch(&mut next, patch);
        write_atomic(&self.path, &serde_json::to_vec_pretty(&next)?)?;
        *value = next.clone();
        Ok(next)
    }
}

fn merge_patch(target: &mut Value, patch: Value) {
    let Value::Object(patch) = patch else {
        *target = patch;
        return;
    };
    if !target.is_object() {
        *target = Value::Object(Map::new());
    }
    let map = target.as_object_mut().expect("es objeto");
    for (key, val) in patch {
        if val.is_null() {
            map.remove(&key);
        } else {
            merge_patch(map.entry(key).or_insert(Value::Null), val);
        }
    }
}

/// Escribe en un temporal y lo renombra: un corte a mitad no deja el fichero roto.
fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)
}
