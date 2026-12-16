use usage_core::snapshot::{merge_stale, parse_output, Snapshot};

const REAL: &str = r#"{"fetched_at": "2026-12-16T14:26:44Z", "providers": [
 {"id": "claude", "name": "Claude", "plan": "pro", "error": null, "groups": [
   {"id": "claude", "name": null, "buckets": [
     {"id": "claude-5h", "window": "5h", "remaining": 95.3, "resets_at": "2026-12-16T16:20:00.426891+00:00"},
     {"id": "claude-weekly", "window": "weekly", "remaining": 28.5, "resets_at": "2026-12-18T03:00:00.426909+00:00"}]}]},
 {"id": "antigravity", "name": "Antigravity", "plan": null, "error": null, "groups": [
   {"id": "gemini", "name": "Gemini", "buckets": [
     {"id": "gemini-5h", "window": "5h", "remaining": 99.0, "resets_at": "2026-12-16T19:22:16Z"},
     {"id": "gemini-weekly", "window": "weekly", "remaining": 9.3, "resets_at": "2026-12-20T18:40:49Z"}]},
   {"id": "pool", "name": "Claude & ChatGPT", "buckets": [
     {"id": "3p-5h", "window": "5h", "remaining": 0.0, "resets_at": "2026-12-16T16:07:02Z"},
     {"id": "3p-weekly", "window": "weekly", "remaining": 50.0, "resets_at": "2026-12-23T11:07:02Z"}]}]}]}"#;

fn one_line(s: &str) -> String {
    s.lines().map(str::trim).collect::<Vec<_>>().join("")
}

fn claude_error(msg: &str) -> String {
    format!(
        r#"{{"fetched_at":"2026-12-16T15:00:00Z","providers":[{{"id":"claude","name":"Claude","plan":"pro","error":"{msg}","groups":[]}}]}}"#
    )
}

#[test]
fn parses_the_fetcher_output() {
    let snap = parse_output(one_line(REAL).as_bytes()).unwrap();
    assert_eq!(snap.fetched_at, "2026-12-16T14:26:44Z");
    let ids: Vec<_> = snap.providers.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(ids, ["claude", "antigravity"]);
    let pool = &snap.providers[1].groups[1];
    assert_eq!(pool.name.as_deref(), Some("Claude & ChatGPT"));
    assert_eq!(pool.buckets[1].remaining, 50.0);
    assert_eq!(snap.providers[0].groups[0].buckets[0].window, "5h");
}

#[test]
fn ignores_noise_printed_before_the_json_line() {
    let noisy = format!("Welcome to Ubuntu\nlast login: today\n{}\n", one_line(REAL));
    let snap = parse_output(noisy.as_bytes()).unwrap();
    assert_eq!(snap.providers.len(), 2);
}

#[test]
fn clamps_remaining_into_0_100() {
    let raw = r#"{"fetched_at":"x","providers":[{"id":"a","name":"A","groups":[{"id":"g","name":null,"buckets":[
        {"id":"hi","window":"5h","remaining":140},{"id":"lo","window":"weekly","remaining":-3}]}]}]}"#;
    let snap = parse_output(one_line(raw).as_bytes()).unwrap();
    let b = &snap.providers[0].groups[0].buckets;
    assert_eq!((b[0].remaining, b[1].remaining), (100.0, 0.0));
}

#[test]
fn rejects_output_without_json_and_quotes_it() {
    let err = parse_output(b"python3: command not found\n").unwrap_err();
    assert!(err.to_string().contains("python3: command not found"), "{err}");
}

#[test]
fn keeps_previous_quotas_when_a_provider_fails() {
    let prev = parse_output(one_line(REAL).as_bytes()).unwrap();
    let next = parse_output(claude_error("429").as_bytes()).unwrap();
    let merged = merge_stale(Some(&prev), next);
    let claude = &merged.providers[0];
    assert!(claude.stale);
    assert_eq!(claude.error.as_deref(), Some("429"));
    assert_eq!(claude.groups, prev.providers[0].groups);
}

#[test]
fn fresh_data_is_not_stale() {
    let prev = parse_output(claude_error("429").as_bytes()).unwrap();
    let next = parse_output(one_line(REAL).as_bytes()).unwrap();
    let merged: Snapshot = merge_stale(Some(&prev), next.clone());
    assert_eq!(merged, next);
    assert!(merged.providers.iter().all(|p| !p.stale));
}

#[test]
fn error_without_previous_data_stays_empty() {
    let next = parse_output(claude_error("sin sesion").as_bytes()).unwrap();
    let merged = merge_stale(None, next);
    assert!(merged.providers[0].groups.is_empty());
    assert!(!merged.providers[0].stale);
}

#[test]
fn a_provider_that_reports_data_is_never_replaced() {
    let prev = parse_output(one_line(REAL).as_bytes()).unwrap();
    let mut next = prev.clone();
    next.providers[0].error = Some("aviso".into());
    next.providers[0].groups[0].buckets[0].remaining = 1.0;
    let merged = merge_stale(Some(&prev), next.clone());
    assert_eq!(merged, next);
    assert!(!merged.providers[0].stale);
}

#[test]
fn previous_data_is_only_taken_from_the_same_provider() {
    let mut prev = parse_output(one_line(REAL).as_bytes()).unwrap();
    prev.providers[0].groups.clear();
    let next = parse_output(claude_error("429").as_bytes()).unwrap();
    let merged = merge_stale(Some(&prev), next);
    assert!(merged.providers[0].groups.is_empty(), "no hereda los grupos de Antigravity");
    assert!(!merged.providers[0].stale);
}

mod usage_state {
    use super::*;
    use usage_core::usage_state::UsageState;

    #[test]
    fn a_successful_fetch_stores_the_merged_snapshot_and_clears_the_error() {
        let mut state = UsageState { snapshot: None, error: Some("antes".into()), fetching: true };
        state.finish(Ok(parse_output(one_line(REAL).as_bytes()).unwrap()));
        assert!(!state.fetching);
        assert_eq!(state.error, None);
        let ok = state.snapshot.clone().unwrap();
        state.finish(Ok(parse_output(claude_error("429").as_bytes()).unwrap()));
        let claude = &state.snapshot.as_ref().unwrap().providers[0];
        assert!(claude.stale, "conserva los datos anteriores");
        assert_eq!(claude.groups, ok.providers[0].groups);
    }

    #[test]
    fn a_failed_fetch_keeps_the_last_snapshot_and_reports_why() {
        let snap = parse_output(one_line(REAL).as_bytes()).unwrap();
        let mut state = UsageState { snapshot: Some(snap.clone()), error: None, fetching: true };
        state.finish(Err("WSL no respondió".into()));
        assert_eq!(state, UsageState { snapshot: Some(snap), error: Some("WSL no respondió".into()), fetching: false });
    }
}
