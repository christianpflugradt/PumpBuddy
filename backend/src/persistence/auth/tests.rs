use super::{
    SideMenuMiddleClickCounts, SideMenuMiddleScreen, parse_max_load_kg_preference,
    parse_side_menu_middle_click_counts, serialize_side_menu_middle_click_counts,
};

// @verifies REQ-0411
#[test]
fn max_load_preference_falls_back_to_default_when_unusable() {
    assert!((parse_max_load_kg_preference(Some(" 150.5 ".to_owned())) - 150.5).abs() < 1e-9);
    for raw in [
        None,
        Some(String::new()),
        Some("abc".to_owned()),
        Some("0".to_owned()),
        Some("-5".to_owned()),
        Some("inf".to_owned()),
        Some("NaN".to_owned()),
    ] {
        assert!((parse_max_load_kg_preference(raw) - 200.0).abs() < 1e-9);
    }
}

// @verifies REQ-0332
#[test]
fn side_menu_counts_parse_leniently_and_fall_back_to_zero() {
    let parsed = parse_side_menu_middle_click_counts(Some(
        r#"{"history":2,"gyms":4,"unknown":99}"#.to_owned(),
    ));
    assert_eq!(
        parsed,
        SideMenuMiddleClickCounts {
            progress: 0,
            history: 2,
            exercises: 0,
            training_plans: 0,
            gyms: 4,
        }
    );

    for raw in [
        None,
        Some(String::new()),
        Some("not json".to_owned()),
        Some("[1,2]".to_owned()),
        Some(r#"{"history":-1}"#.to_owned()),
        Some(r#"{"history":"two"}"#.to_owned()),
    ] {
        assert_eq!(
            parse_side_menu_middle_click_counts(raw),
            SideMenuMiddleClickCounts::default()
        );
    }
}

// @verifies REQ-0123
#[test]
fn side_menu_counts_increment_only_the_selected_screen_and_round_trip() {
    let mut counts = SideMenuMiddleClickCounts::default();
    counts.increment(SideMenuMiddleScreen::Gyms);
    counts.increment(SideMenuMiddleScreen::Gyms);
    counts.increment(SideMenuMiddleScreen::Progress);

    assert_eq!(counts.gyms, 2);
    assert_eq!(counts.progress, 1);
    assert_eq!(counts.history, 0);

    let serialized = serialize_side_menu_middle_click_counts(&counts);
    assert_eq!(
        parse_side_menu_middle_click_counts(Some(serialized)),
        counts
    );
}

// @verifies REQ-0415
#[test]
fn side_menu_counts_saturate_instead_of_overflowing() {
    let mut counts = SideMenuMiddleClickCounts {
        history: i64::MAX,
        ..SideMenuMiddleClickCounts::default()
    };
    counts.increment(SideMenuMiddleScreen::History);

    assert_eq!(counts.history, i64::MAX);
}
