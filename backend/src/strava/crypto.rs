use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, Generate, KeyInit, Payload},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};

const KEY_BYTES: usize = 32;
const NONCE_BYTES: usize = 12;

#[derive(Debug, PartialEq, Eq)]
pub enum CryptoError {
    InvalidKey,
    Encrypt,
    Decrypt,
}

/// Encrypts stored Strava values with AES-256-GCM. Every ciphertext binds the
/// owning user and the column through the associated data, so a value cannot
/// be moved to another row or column.
#[derive(Clone)]
pub struct StravaCipher {
    cipher: Aes256Gcm,
}

impl std::fmt::Debug for StravaCipher {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("StravaCipher")
    }
}

impl StravaCipher {
    pub fn from_base64_key(encoded: &str) -> Result<Self, CryptoError> {
        let bytes = STANDARD
            .decode(encoded.trim())
            .map_err(|_| CryptoError::InvalidKey)?;
        if bytes.len() != KEY_BYTES {
            return Err(CryptoError::InvalidKey);
        }
        let cipher = Aes256Gcm::new_from_slice(&bytes).map_err(|_| CryptoError::InvalidKey)?;
        Ok(Self { cipher })
    }

    pub fn encrypt(
        &self,
        user_id: &str,
        column: &str,
        plaintext: &str,
    ) -> Result<Vec<u8>, CryptoError> {
        let nonce = Nonce::generate();
        let aad = associated_data(user_id, column);
        let ciphertext = self
            .cipher
            .encrypt(
                &nonce,
                Payload {
                    msg: plaintext.as_bytes(),
                    aad: &aad,
                },
            )
            .map_err(|_| CryptoError::Encrypt)?;
        let mut stored = nonce.to_vec();
        stored.extend_from_slice(&ciphertext);
        Ok(stored)
    }

    pub fn decrypt(
        &self,
        user_id: &str,
        column: &str,
        stored: &[u8],
    ) -> Result<String, CryptoError> {
        if stored.len() <= NONCE_BYTES {
            return Err(CryptoError::Decrypt);
        }
        let (nonce_bytes, ciphertext) = stored.split_at(NONCE_BYTES);
        let nonce = Nonce::try_from(nonce_bytes).map_err(|_| CryptoError::Decrypt)?;
        let aad = associated_data(user_id, column);
        let plaintext = self
            .cipher
            .decrypt(
                &nonce,
                Payload {
                    msg: ciphertext,
                    aad: &aad,
                },
            )
            .map_err(|_| CryptoError::Decrypt)?;
        String::from_utf8(plaintext).map_err(|_| CryptoError::Decrypt)
    }
}

fn associated_data(user_id: &str, column: &str) -> Vec<u8> {
    format!("{user_id}:{column}").into_bytes()
}

#[cfg(test)]
mod tests;
