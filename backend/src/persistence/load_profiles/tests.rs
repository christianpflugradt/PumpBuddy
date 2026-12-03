use super::{
    PersistenceError, load_profile_definition_to_kg, load_profile_definition_to_kg_capped,
};

fn parse_json(raw: &str) -> sqlx::types::JsonValue {
    raw.parse().expect("test fixture should contain valid json")
}

// @verifies REQ-0451
#[test]
fn load_profile_definition_to_kg_fixed_list_kg_returns_sorted_values() {
    let definition = parse_json(r#"{"kind":"fixed_list","values":[20.0,10.0,15.0]}"#);

    let loads = load_profile_definition_to_kg(&definition, "KG")
        .expect("fixed_list kg definition should convert");

    assert_eq!(loads, vec![10.0, 15.0, 20.0]);
}

// @verifies REQ-0452
#[test]
fn load_profile_definition_to_kg_fixed_list_lbs_converts_to_kg() {
    let definition = parse_json(r#"{"kind":"fixed_list","values":[45.0,90.0]}"#);

    let loads = load_profile_definition_to_kg(&definition, "LBS")
        .expect("fixed_list lbs definition should convert");

    assert!((loads[0] - 20.411_656_65).abs() < 1e-9);
    assert!((loads[1] - 40.823_313_3).abs() < 1e-9);
}

// @verifies REQ-0453
#[test]
fn load_profile_definition_to_kg_formula_reachable_cap_includes_300() {
    let definition = parse_json(r#"{"kind":"formula","min":100.0,"step":50.0}"#);

    let loads = load_profile_definition_to_kg(&definition, "KG")
        .expect("formula with reachable cap should convert");

    assert_eq!(loads, vec![100.0, 150.0, 200.0, 250.0, 300.0]);
}

// @verifies REQ-0453
#[test]
fn load_profile_definition_to_kg_formula_unreachable_cap_excludes_300() {
    let definition = parse_json(r#"{"kind":"formula","min":90.0,"step":40.0}"#);

    let loads = load_profile_definition_to_kg(&definition, "KG")
        .expect("formula with unreachable cap should convert");

    assert_eq!(loads, vec![90.0, 130.0, 170.0, 210.0, 250.0, 290.0]);
    assert!(!loads.iter().any(|value| (*value - 300.0).abs() < 1e-9));
}

// @verifies REQ-0454
#[test]
fn load_profile_definition_to_kg_formula_min_above_cap_returns_error() {
    let definition = parse_json(r#"{"kind":"formula","min":310.0,"step":5.0}"#);

    let error = load_profile_definition_to_kg(&definition, "KG")
        .expect_err("formula with min above cap should fail");

    let message = match error {
        PersistenceError::Conflict(message) => message,
        other => panic!("unexpected error variant: {other:?}"),
    };

    assert!(message.contains("exceeds 300kg cap"));
}

// @verifies REQ-0455
#[test]
fn load_profile_definition_to_kg_capped_formula_can_expand_above_default_cap() {
    let definition = parse_json(r#"{"kind":"formula","min":290.0,"step":25.0}"#);

    let loads = load_profile_definition_to_kg_capped(&definition, "KG", 340.0)
        .expect("formula should expand to caller cap");

    assert_eq!(loads, vec![290.0, 315.0, 340.0]);
}

// @verifies REQ-0455
#[test]
fn load_profile_definition_to_kg_capped_fixed_list_filters_above_max() {
    let definition = parse_json(r#"{"kind":"fixed_list","values":[100.0,275.0,150.0]}"#);

    let loads = load_profile_definition_to_kg_capped(&definition, "KG", 200.0)
        .expect("fixed_list should filter to caller cap");

    assert_eq!(loads, vec![100.0, 150.0]);
}

// @verifies REQ-0455
#[test]
fn load_profile_definition_to_kg_capped_returns_empty_when_profile_exceeds_max() {
    let definition = parse_json(r#"{"kind":"formula","min":250.0,"step":10.0}"#);

    let loads = load_profile_definition_to_kg_capped(&definition, "KG", 200.0)
        .expect("valid formula above caller cap should produce no visible loads");

    assert_eq!(loads, [] as [f64; 0]);
}

// @verifies REQ-0451
#[test]
fn load_profile_definition_to_kg_fixed_list_removes_duplicates() {
    let definition = parse_json(r#"{"kind":"fixed_list","values":[10.0,10.0,5.0]}"#);

    let loads = load_profile_definition_to_kg(&definition, "KG").expect("duplicates collapse");

    assert_eq!(loads, vec![5.0, 10.0]);
}

// @verifies REQ-0456
#[test]
fn load_profile_expansion_rejects_malformed_definitions_and_caps() {
    let unknown_kind = parse_json(r#"{"kind":"weird"}"#);
    let empty_list = parse_json(r#"{"kind":"fixed_list","values":[]}"#);
    let zero_step = parse_json(r#"{"kind":"formula","min":0,"step":0}"#);
    let valid = parse_json(r#"{"kind":"fixed_list","values":[10.0]}"#);

    for definition in [&unknown_kind, &empty_list, &zero_step] {
        assert!(matches!(
            load_profile_definition_to_kg(definition, "KG"),
            Err(PersistenceError::Conflict(_))
        ));
    }
    assert!(matches!(
        load_profile_definition_to_kg(&valid, "STONE"),
        Err(PersistenceError::Conflict(_))
    ));
    for cap in [-1.0, f64::NAN, f64::INFINITY] {
        assert!(matches!(
            load_profile_definition_to_kg_capped(&valid, "KG", cap),
            Err(PersistenceError::Conflict(_))
        ));
    }
}
