use super::*;

const KEY: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const OTHER_KEY: &str = "H4+NjYyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIw=";
const USER: &str = "6f5f0c1e-2b8a-4a5e-9a0e-1c3d5e7f9a0b";
const OTHER_USER: &str = "7a6a1d2f-3c9b-4b6f-8b1f-2d4e6f8a0b1c";

fn cipher() -> StravaCipher {
    StravaCipher::from_base64_key(KEY).expect("test key should parse")
}

fn token(cipher: &StravaCipher) -> Vec<u8> {
    cipher
        .encrypt(USER, "access_token_enc", "synthetic-token")
        .expect("encrypt")
}

// @verifies REQ-1123
#[test]
fn round_trips_a_value() {
    let stored = token(&cipher());

    assert_eq!(
        cipher()
            .decrypt(USER, "access_token_enc", &stored)
            .expect("decrypt"),
        "synthetic-token"
    );
}

// @verifies REQ-1123
#[test]
fn stored_value_hides_the_plaintext_and_uses_a_fresh_nonce() {
    let first = token(&cipher());
    let second = token(&cipher());

    assert_ne!(first, second);
    assert!(!String::from_utf8_lossy(&first).contains("synthetic-token"));
}

// @verifies REQ-1123
#[test]
fn rejects_a_value_moved_to_another_user_or_column() {
    let stored = token(&cipher());

    assert_eq!(
        cipher().decrypt(OTHER_USER, "access_token_enc", &stored),
        Err(CryptoError::Decrypt)
    );
    assert_eq!(
        cipher().decrypt(USER, "refresh_token_enc", &stored),
        Err(CryptoError::Decrypt)
    );
}

// @verifies REQ-1123
#[test]
fn rejects_a_value_encrypted_with_another_key() {
    let stored = token(&cipher());
    let other = StravaCipher::from_base64_key(OTHER_KEY).expect("other key");

    assert_eq!(
        other.decrypt(USER, "access_token_enc", &stored),
        Err(CryptoError::Decrypt)
    );
}

#[test]
fn rejects_truncated_and_tampered_values() {
    let mut stored = token(&cipher());

    assert_eq!(
        cipher().decrypt(USER, "access_token_enc", &stored[..8]),
        Err(CryptoError::Decrypt)
    );
    let last = stored.len() - 1;
    stored[last] ^= 1;
    assert_eq!(
        cipher().decrypt(USER, "access_token_enc", &stored),
        Err(CryptoError::Decrypt)
    );
}

#[test]
fn rejects_malformed_keys() {
    assert_eq!(
        StravaCipher::from_base64_key("not base64!").err(),
        Some(CryptoError::InvalidKey)
    );
    assert_eq!(
        StravaCipher::from_base64_key("AAEC").err(),
        Some(CryptoError::InvalidKey)
    );
}
