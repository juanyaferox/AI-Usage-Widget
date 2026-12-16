use serde_json::json;
use usage_core::store::JsonStore;

#[test]
fn starts_empty_when_the_file_does_not_exist() {
    let dir = tempfile::tempdir().unwrap();
    let store = JsonStore::open(dir.path().join("nested/settings.json"));
    assert_eq!(store.get(), json!({}));
}

#[test]
fn merges_patches_and_persists_them() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.json");
    let store = JsonStore::open(&path);
    store.update(json!({"theme": "claro", "colors": {"claude": "#111", "gemini": "#222"}})).unwrap();
    let merged = store.update(json!({"colors": {"claude": "#333"}, "width": 360})).unwrap();
    let expected = json!({"theme": "claro", "width": 360, "colors": {"claude": "#333", "gemini": "#222"}});
    assert_eq!(merged, expected);
    assert_eq!(JsonStore::open(&path).get(), expected, "se lee igual tras reabrir");
}

#[test]
fn null_in_a_patch_removes_the_key() {
    let dir = tempfile::tempdir().unwrap();
    let store = JsonStore::open(dir.path().join("s.json"));
    store.update(json!({"a": 1, "b": 2})).unwrap();
    assert_eq!(store.update(json!({"a": null})).unwrap(), json!({"b": 2}));
}

#[test]
fn applying_the_same_patch_twice_gives_the_same_state() {
    let dir = tempfile::tempdir().unwrap();
    let store = JsonStore::open(dir.path().join("s.json"));
    let patch = json!({"compact": true, "colors": {"pool": "#abc"}});
    let once = store.update(patch.clone()).unwrap();
    assert_eq!(store.update(patch).unwrap(), once);
}

#[test]
fn a_corrupt_file_is_treated_as_empty() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("s.json");
    std::fs::write(&path, "{ esto no es json").unwrap();
    assert_eq!(JsonStore::open(&path).get(), json!({}));
}
