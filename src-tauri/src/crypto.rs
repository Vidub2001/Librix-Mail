//! Chiffrement des fichiers de sauvegarde et du coffre du mode portable :
//!
//! - clé dérivée du mot de passe par PBKDF2-HMAC-SHA256 (sel aléatoire) ;
//! - chiffrement `ChaCha20` (RFC 8439) ;
//! - authentification HMAC-SHA256 du tout (chiffrer puis authentifier) :
//!   un mauvais mot de passe ou un fichier modifié est refusé avant tout
//!   déchiffrement.
//!
//! Les primitives viennent des crates `RustCrypto` (`sha2`, `hmac`, `pbkdf2`,
//! `chacha20`), déjà dans l'arbre des dépendances par `librix-smime`
//! (lot CR) ; le format des fichiers n'a pas changé. Chaque primitive reste
//! vérifiée par les vecteurs de test officiels, et un fichier fabriqué par
//! une autre implémentation s'ouvre (`cr_fichier_ecrit_ailleurs_lisible`).

use chacha20::cipher::{KeyIvInit, StreamCipher, StreamCipherSeek};
use chacha20::ChaCha20;
use hmac::digest::KeyInit;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

use crate::json::{self, Json};
use mail_core::compose::{base64, base64_decode};

// ================================================================ primitives (RustCrypto)

/// SHA-256 de `data`.
pub(crate) fn sha256(data: &[u8]) -> [u8; 32] {
    Sha256::digest(data).into()
}

/// HMAC-SHA256 de la suite `parts`, comme si elles étaient mises bout à bout.
fn hmac_parts(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut mac = <Hmac<Sha256> as KeyInit>::new_from_slice(key).expect("HMAC accepte une clé de toute longueur");
    for part in parts {
        mac.update(part);
    }
    mac.finalize().into_bytes().into()
}

#[cfg(test)]
pub(crate) fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    hmac_parts(key, &[data])
}

/// PBKDF2-HMAC-SHA256 : `length` octets tirés de `password` et `salt`.
pub(crate) fn pbkdf2_sha256(password: &[u8], salt: &[u8], iterations: u32, length: usize) -> Vec<u8> {
    let mut out = vec![0u8; length];
    pbkdf2::pbkdf2_hmac::<Sha256>(password, salt, iterations, &mut out);
    out
}

/// `ChaCha20` (RFC 8439) : chiffre ou déchiffre (même opération) à partir du
/// bloc numéro `counter`.
///
/// # Panics
///
/// Au-delà de 256 Gio de données : le compteur de blocs de `ChaCha20` n'a que
/// 32 bits, et le réutiliser exposerait le texte chiffré.
pub(crate) fn chacha20(key: &[u8; 32], nonce: &[u8; 12], counter: u32, data: &[u8]) -> Vec<u8> {
    let mut cipher = ChaCha20::new(key.into(), nonce.into());
    cipher.seek(u64::from(counter) * 64);
    let mut out = data.to_vec();
    cipher.apply_keystream(&mut out);
    out
}

// ================================================================ fichier de sauvegarde

const FORMAT: &str = "librixmail-backup";
/// Même format, écrit par les versions précédentes (ancien nom technique) :
/// sauvegardes et coffres restent lisibles.
const OLD_FORMAT: &str = "vortexmail-backup";
const VERSION: i64 = 1;
/// Ralentit les essais de mots de passe ; enregistré dans le fichier. 600 000
/// pour PBKDF2-HMAC-SHA256, comme le recommande l'OWASP (200 000 avant le
/// lot F5 : ces fichiers restent lisibles, et le coffre est réécrit au
/// déverrouillage ; relecture complète n° 26).
pub(crate) const ITERATIONS: u32 = 600_000;

/// Nombre d'itérations d'un fichier chiffré, s'il est lisible.
pub(crate) fn sealed_iterations(file: &str) -> Option<u32> {
    envelope(file).ok().map(|e| e.iterations)
}

/// Égalité en temps constant (le MAC ne se devine pas octet par octet).
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn keys(password: &str, salt: &[u8], iterations: u32) -> ([u8; 32], [u8; 32]) {
    let derived = pbkdf2_sha256(password.as_bytes(), salt, iterations, 64);
    let mut enc = [0u8; 32];
    let mut mac = [0u8; 32];
    enc.copy_from_slice(&derived[..32]);
    mac.copy_from_slice(&derived[32..]);
    (enc, mac)
}

fn authenticate(format: &str, mac_key: &[u8; 32], iterations: u32, salt: &[u8], nonce: &[u8], data: &[u8]) -> [u8; 32] {
    let header = format!("{format}|{VERSION}|{iterations}|");
    hmac_parts(mac_key, &[header.as_bytes(), salt, nonce, data])
}

/// Chiffre `plain` avec le mot de passe ; renvoie le contenu du fichier (JSON).
pub(crate) fn seal(password: &str, plain: &[u8]) -> Result<String, String> {
    seal_with(password, plain, ITERATIONS)
}

/// Clés tirées d'un mot de passe une fois pour toutes (coffre du mode
/// portable, audit P7 : 600 000 tours de PBKDF2 à chaque secret enregistré).
/// Chaque fichier écrit garde un nonce aléatoire neuf.
pub(crate) struct SealKey {
    iterations: u32,
    salt: [u8; 16],
    enc: [u8; 32],
    mac: [u8; 32],
}

/// Clés effacées de la mémoire quand le coffre se ferme (audit S14) :
/// remplies de zéros, et `black_box` empêche le compilateur d'omettre
/// l'écriture d'une valeur qui ne sera plus lue.
impl Drop for SealKey {
    fn drop(&mut self) {
        self.enc.fill(0);
        self.mac.fill(0);
        std::hint::black_box((&self.enc, &self.mac));
    }
}

/// Efface `text` de la mémoire avant de le rendre (voir [`SealKey`]).
pub(crate) fn wipe(text: &mut String) {
    let mut bytes = std::mem::take(text).into_bytes();
    bytes.fill(0);
    std::hint::black_box(&bytes);
}

impl SealKey {
    /// Nouveau sel, clés tirées de `password`.
    ///
    /// # Errors
    ///
    /// Mot de passe trop court, ou générateur aléatoire du système indisponible.
    pub(crate) fn derive(password: &str) -> Result<Self, String> {
        Self::derive_with(password, ITERATIONS)
    }

    fn derive_with(password: &str, iterations: u32) -> Result<Self, String> {
        if password.chars().count() < 8 {
            return Err(tr!("Mot de passe trop court : 8 caractères au moins.").into());
        }
        let salt = crate::oauth::random_bytes::<16>()?;
        let (enc, mac) = keys(password, &salt, iterations);
        Ok(SealKey { iterations, salt, enc, mac })
    }

    /// Comme [`seal`], sans refaire le calcul de clé.
    ///
    /// # Errors
    ///
    /// Générateur aléatoire du système indisponible.
    pub(crate) fn seal(&self, plain: &[u8]) -> Result<String, String> {
        let nonce = crate::oauth::random_bytes::<12>()?;
        Ok(sealed_file(FORMAT, self.iterations, &self.salt, &nonce, &self.enc, &self.mac, plain))
    }
}

pub(crate) fn seal_with(password: &str, plain: &[u8], iterations: u32) -> Result<String, String> {
    if password.chars().count() < 8 {
        return Err(tr!("Mot de passe trop court : 8 caractères au moins.").into());
    }
    let salt = crate::oauth::random_bytes::<16>()?;
    let nonce = crate::oauth::random_bytes::<12>()?;
    let (enc, mac_key) = keys(password, &salt, iterations);
    Ok(sealed_file(FORMAT, iterations, &salt, &nonce, &enc, &mac_key, plain))
}

/// Contenu du fichier chiffré (JSON), clés déjà tirées.
fn sealed_file(format: &str, iterations: u32, salt: &[u8], nonce: &[u8; 12], enc: &[u8; 32], mac_key: &[u8; 32], plain: &[u8]) -> String {
    let data = chacha20(enc, nonce, 1, plain);
    let mac = authenticate(format, mac_key, iterations, salt, nonce, &data);
    Json::obj([
        ("format", format.into()),
        ("version", VERSION.into()),
        ("kdf", "pbkdf2-sha256".into()),
        ("iterations", i64::from(iterations).into()),
        ("cipher", "chacha20+hmac-sha256".into()),
        ("salt", base64(salt).into()),
        ("nonce", base64(nonce).into()),
        ("data", base64(&data).into()),
        ("mac", base64(&mac).into()),
    ])
    .to_text()
}

/// Pourquoi un fichier chiffré ne s'ouvre pas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum OpenError {
    /// Pas un fichier chiffré par Librix Mail, ou fichier abîmé dans sa structure.
    NotSealed,
    /// Format d'une version plus récente de Librix Mail.
    NewerVersion,
    /// Contrôle d'intégrité en échec : autre mot de passe, ou données modifiées.
    WrongPassword,
}

impl OpenError {
    #[must_use]
    pub(crate) fn message(self) -> String {
        match self {
            OpenError::NotSealed => tr!("Ce fichier n'est pas une sauvegarde de Librix Mail.").to_string(),
            OpenError::NewerVersion => tr!("Sauvegarde créée par une version plus récente de Librix Mail : mettez-la à jour.").to_string(),
            OpenError::WrongPassword => tr!("Mot de passe incorrect, ou fichier endommagé.").to_string(),
        }
    }
}

/// Vérifie puis déchiffre un fichier de sauvegarde.
pub(crate) fn open(password: &str, file: &str) -> Result<Vec<u8>, String> {
    open_sealed(password, file).map_err(OpenError::message)
}

/// Comme `open`, avec la raison d'un échec (coffre du mode portable : un
/// fichier abîmé n'est pas un mot de passe incorrect, relecture C3).
///
/// # Errors
///
/// Voir [`OpenError`].
pub(crate) fn open_sealed(password: &str, file: &str) -> Result<Vec<u8>, OpenError> {
    let e = envelope(file)?;
    let (enc, mac_key) = keys(password, &e.salt, e.iterations);
    if !same(&authenticate(e.format, &mac_key, e.iterations, &e.salt, &e.nonce, &e.data), &e.mac) {
        return Err(OpenError::WrongPassword);
    }
    Ok(chacha20(&enc, &e.nonce, 1, &e.data))
}

/// Enveloppe d'un fichier chiffré, lue sans aucun calcul de clé.
pub(crate) struct Envelope {
    /// Format lu ([`FORMAT`], ou [`OLD_FORMAT`] pour un fichier plus ancien).
    format: &'static str,
    iterations: u32,
    salt: Vec<u8>,
    nonce: [u8; 12],
    data: Vec<u8>,
    mac: Vec<u8>,
}

/// Lit l'enveloppe JSON d'une sauvegarde ou du coffre (format, version,
/// itérations bornées, champs en base64), avant tout calcul de clé.
///
/// # Errors
///
/// Voir [`OpenError`] : pas une sauvegarde, ou version plus récente.
pub(crate) fn envelope(file: &str) -> Result<Envelope, OpenError> {
    let not_backup = || OpenError::NotSealed;
    let v = json::parse(file.trim()).map_err(|_| not_backup())?;
    let format = [FORMAT, OLD_FORMAT].into_iter().find(|f| *f == v.get("format").text()).ok_or_else(not_backup)?;
    let version = v.get("version").as_i64().unwrap_or(0);
    if version != VERSION {
        return Err(OpenError::NewerVersion);
    }
    let iterations =
        v.get("iterations").as_i64().and_then(|n| u32::try_from(n).ok()).filter(|n| (1..=10_000_000).contains(n)).ok_or_else(not_backup)?;
    let field = |name: &str| base64_decode(v.get(name).text()).map_err(|_| not_backup());
    let (salt, nonce, data, mac) = (field("salt")?, field("nonce")?, field("data")?, field("mac")?);
    let nonce: [u8; 12] = nonce.try_into().map_err(|_| not_backup())?;
    Ok(Envelope { format, iterations, salt, nonce, data, mac })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        use std::fmt::Write as _;
        bytes.iter().fold(String::new(), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
    }

    #[test]
    fn cr_fichier_ecrit_ailleurs_lisible() {
        // Écrit par une autre implémentation (Python, `cryptography` et
        // `hashlib`), au format des versions précédentes : le passage aux
        // primitives RustCrypto ne change rien aux fichiers (lot CR).
        let file = r#"{"format":"librixmail-backup","version":1,"kdf":"pbkdf2-sha256","iterations":1000,"cipher":"chacha20+hmac-sha256","salt":"BwcHBwcHBwcHBwcHBwcHBw==","nonce":"CQkJCQkJCQkJCQkJ","data":"4rDAH8izpj9FtzWy8Vm6t0YDQDjd1YNPxQkeug==","mac":"IXRi3tXMct6V0BbcMTvoyyHvIopufxrYOrXiQSBWUJ4="}"#;
        assert_eq!(open("mot de passe maître", file).unwrap(), "écrit par Librix Mail 0.5.0".as_bytes());
        assert!(open("autre mot de passe", file).is_err());
    }

    #[test]
    fn fichiers_des_versions_precedentes_lisibles() {
        let (salt, nonce) = ([7u8; 16], [9u8; 12]);
        let (enc, mac) = keys("mot de passe maître", &salt, 1000);
        let old = sealed_file(OLD_FORMAT, 1000, &salt, &nonce, &enc, &mac, b"ancien");
        assert_eq!(open("mot de passe maître", &old).unwrap(), b"ancien", "ancien format toujours ouvert");
        let renamed = old.replace(OLD_FORMAT, FORMAT);
        assert!(open("mot de passe maître", &renamed).is_err(), "le format fait partie du contrôle d'intégrité");
    }

    #[test]
    fn p7_cle_du_coffre_tiree_une_fois() {
        // 1 000 tours : le même calcul que 600 000, en un instant pour le test.
        let key = SealKey::derive_with("mot de passe maître", 1000).unwrap();
        let (a, b) = (key.seal(b"secret 1").unwrap(), key.seal(b"secret 2").unwrap());
        assert_eq!(open("mot de passe maître", &a).unwrap(), b"secret 1", "lisible comme un fichier ordinaire");
        assert_eq!(open("mot de passe maître", &b).unwrap(), b"secret 2");
        assert_ne!(envelope(&a).unwrap().nonce, envelope(&b).unwrap().nonce, "un nonce neuf à chaque écriture");
        assert_eq!(sealed_iterations(&a), Some(1000));
        assert!(open("autre mot de passe", &a).is_err());
        assert!(SealKey::derive("court").is_err(), "8 caractères au moins");
    }

    #[test]
    fn sha256_vectors() {
        assert_eq!(hex(&sha256(b"abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(hex(&sha256(b"")), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        // Vecteur du NIST : un million de « a ».
        assert_eq!(hex(&sha256(&vec![b'a'; 1_000_000])), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
        let long = b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
        assert_eq!(hex(&sha256(long)), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    }

    #[test]
    fn hmac_and_pbkdf2_vectors() {
        assert_eq!(
            hex(&hmac_sha256(b"key", b"The quick brown fox jumps over the lazy dog")),
            "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
        );
        // RFC 7914, section 11.
        assert_eq!(
            hex(&pbkdf2_sha256(b"passwd", b"salt", 1, 64)),
            "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc\
             49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783"
        );
        assert_eq!(
            hex(&pbkdf2_sha256(b"Password", b"NaCl", 80000, 64)),
            "4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56\
             a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d"
        );
    }

    #[test]
    fn chacha20_rfc8439() {
        let key: [u8; 32] = std::array::from_fn(|i| u8::try_from(i).unwrap());
        let nonce = [0, 0, 0, 0, 0, 0, 0, 0x4a, 0, 0, 0, 0];
        let plain = b"Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";
        let cipher = chacha20(&key, &nonce, 1, plain);
        assert_eq!(
            hex(&cipher),
            "6e2e359a2568f98041ba0728dd0d6981e97e7aec1d4360c20a27afccfd9fae0bf91b65c5524733ab8f593dabcd62b357\
             1639d624e65152ab8f530c359f0861d807ca0dbf500d6a6156a38e088a22b65e52bc514d16ccf806818ce91ab7793736\
             5af90bbf74a35be6b40b8eedf2785e42874d"
        );
        assert_eq!(chacha20(&key, &nonce, 1, &cipher), plain);
    }

    #[test]
    fn backup_file_round_trip() {
        let secret = "comptes, mots de passe et réglages".repeat(20);
        let file = seal_with("correct horse battery", secret.as_bytes(), 1000).unwrap();
        assert!(file.contains("\"format\":\"librixmail-backup\""));
        assert!(!file.contains("réglages"));
        assert_eq!(open("correct horse battery", &file).unwrap(), secret.as_bytes());
        assert_eq!(open("mauvais mot de passe", &file).unwrap_err(), "Mot de passe incorrect, ou fichier endommagé.");

        // Une seule lettre modifiée dans les données : refusé.
        let mut v = json::parse(&file).unwrap();
        let data = v.get("data").text().to_string();
        let flipped = match data.strip_prefix('A') {
            Some(rest) => format!("B{rest}"),
            None => format!("A{}", &data[1..]),
        };
        v.set("data", flipped.into());
        assert!(open("correct horse battery", &v.to_text()).is_err());

        assert!(open("x", "pas du json").unwrap_err().contains("n'est pas une sauvegarde"));
        assert!(seal("court", b"x").is_err());
        // Deux sauvegardes du même contenu diffèrent (sel et nonce aléatoires).
        assert_ne!(seal_with("correct horse battery", b"x", 10).unwrap(), seal_with("correct horse battery", b"x", 10).unwrap());
    }
}
