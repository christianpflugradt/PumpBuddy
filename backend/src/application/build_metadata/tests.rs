use super::{BuildMetadata, current_build_metadata, render_timestamp_utc};

// @verifies REQ-0393
#[test]
fn renders_rfc3339_timestamps_as_utc() {
    let rendered = render_timestamp_utc("2026-04-14T08:42:30+02:00");
    assert_eq!(rendered, "2026-04-14 06:42 UTC");
}

// @verifies REQ-0393
#[test]
fn renders_unix_epoch_seconds_as_utc() {
    let rendered = render_timestamp_utc("1713076950");
    assert_eq!(rendered, "2024-04-14 06:42 UTC");
}

// @verifies REQ-0393
#[test]
fn preserves_already_formatted_utc_timestamps() {
    let rendered = render_timestamp_utc("2026-04-14 06:42 UTC");
    assert_eq!(rendered, "2026-04-14 06:42 UTC");
}

// @verifies REQ-0393
#[test]
fn unparsable_timestamps_render_as_the_epoch() {
    assert_eq!(render_timestamp_utc("garbage"), "1970-01-01 00:00 UTC");
}

// @verifies REQ-0166
#[test]
fn commit_hashes_are_shortened_to_seven_characters() {
    let metadata = |commit_hash| BuildMetadata {
        app_version: "1.0.0",
        commit_hash,
        build_timestamp: "1713076950",
        channel: "stable",
    };

    assert_eq!(metadata("0123456789abcdef").short_commit_hash(), "0123456");
    assert_eq!(metadata("abc").short_commit_hash(), "abc");
    assert_eq!(metadata("abcdefg").short_commit_hash(), "abcdefg");
}

// @verifies REQ-0166
#[test]
fn current_build_metadata_reports_the_stable_channel() {
    let metadata = current_build_metadata();

    assert_eq!(metadata.channel, "stable");
    assert_ne!(metadata.app_version, "");
    assert_ne!(metadata.commit_hash, "");
    assert_ne!(metadata.build_timestamp, "");
}
