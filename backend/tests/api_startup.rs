use std::process::{Command, Output};

const FAKE_PASSWORD: &str = "topsecretpw";

fn backend() -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_pumpbuddy-backend"));
    command
        .env_remove("BACKEND_HOST")
        .env_remove("BACKEND_PORT")
        .env_remove("DATABASE_URL");
    command
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

fn run_with_host(host: &str) -> Output {
    backend()
        .env("BACKEND_HOST", host)
        .output()
        .expect("backend should run")
}

// @verifies REQ-0167
#[test]
fn help_flags_print_the_environment_variables_and_exit_successfully() {
    for flag in ["--help", "-h"] {
        let output = backend().arg(flag).output().expect("backend should run");
        let stdout = String::from_utf8_lossy(&output.stdout);

        assert!(output.status.success(), "{flag}");
        for expected in [
            "BACKEND_HOST",
            "BACKEND_PORT",
            "DATABASE_URL",
            "migrate",
            "0.0.0.0",
            "8080",
        ] {
            assert!(stdout.contains(expected), "{flag}: {expected}");
        }
    }
}

// @verifies REQ-0168
#[test]
fn bind_address_defaults_to_all_interfaces_on_port_8080() {
    let bad_port = backend()
        .env("BACKEND_PORT", "notaport")
        .output()
        .expect("backend should run");
    assert!(stderr(&bad_port).contains(r#"bind_address="0.0.0.0:notaport""#));

    let bad_host = run_with_host("bad-host");
    assert!(stderr(&bad_host).contains(r#"bind_address="bad-host:8080""#));
}

// @verifies REQ-0169
#[test]
fn invalid_bind_address_exits_with_status_2_and_a_startup_failed_event() {
    let output = run_with_host("not an address");
    let log = stderr(&output);

    assert_eq!(output.status.code(), Some(2));
    assert!(log.contains("event=backend_startup_failed"));
    assert!(log.contains(r#"reason="invalid_bind_address""#));
}

// @verifies REQ-0170
#[test]
fn missing_database_url_exits_with_status_2_and_a_startup_failed_event() {
    let output = backend()
        .env("BACKEND_HOST", "127.0.0.1")
        .env("BACKEND_PORT", "0")
        .output()
        .expect("backend should run");
    let log = stderr(&output);

    assert_eq!(output.status.code(), Some(2));
    assert!(log.contains("event=backend_startup_failed"));
    assert!(log.contains(r#"reason="missing_database_url""#));
}

// @verifies REQ-0171, REQ-0175
#[test]
fn unreachable_database_exits_with_status_1_without_logging_credentials() {
    let output = backend()
        .env("BACKEND_HOST", "127.0.0.1")
        .env("BACKEND_PORT", "0")
        .env(
            "DATABASE_URL",
            format!(
                "postgres://pumpbuddy:{FAKE_PASSWORD}@localhost/pumpbuddy?host=/nonexistent-socket-dir"
            ),
        )
        .output()
        .expect("backend should run");
    let log = stderr(&output);

    assert_eq!(output.status.code(), Some(1));
    assert!(log.contains(r#"reason="database_connect_failed""#));
    assert!(!log.contains(FAKE_PASSWORD));
}

// @verifies REQ-0172
#[test]
fn log_lines_are_single_line_events_with_timestamp_and_version() {
    let output = run_with_host("not an address");
    let log = stderr(&output);
    let mut lines = log.lines();
    let line = lines.next().expect("one log line expected");

    assert!(lines.next().is_none());
    let (timestamp, rest) = line.split_once(' ').expect("timestamp then event");
    assert!(
        timestamp.contains('T') && timestamp.ends_with('Z'),
        "{timestamp}"
    );
    assert!(rest.starts_with("event=backend_startup_failed "));
    assert!(rest.contains(r#" application_version=""#));
}

// @verifies REQ-0173
#[test]
fn log_values_cannot_break_the_line_or_the_quoting() {
    let output = run_with_host("a\nb\"c\\d");
    let log = stderr(&output);

    assert_eq!(log.lines().count(), 1);
    assert!(log.contains(r#"bind_address="a b\"c\\d:8080""#), "{log}");
}

// @verifies REQ-0173
#[test]
fn long_log_values_are_truncated_with_an_ellipsis() {
    let output = run_with_host(&"h".repeat(300));
    let log = stderr(&output);
    let expected = format!(r#"bind_address="{}...""#, "h".repeat(180));

    assert!(log.contains(&expected), "{log}");
    assert!(!log.contains(&"h".repeat(181)));
}
