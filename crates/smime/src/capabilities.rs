// SPDX-FileCopyrightText: Librix Mail contributors
// SPDX-License-Identifier: MIT OR Apache-2.0
//! Chiffrements annoncés dans une signature (lot GC de Librix Mail ; pas dans MailCraft).
//!
//! Attribut signé `SMIMECapabilities` (RFC 8551 §2.5.2) : la liste des algorithmes que le
//! logiciel du signataire sait lire, par ordre de préférence. Librix Mail y lit si AES-256-GCM
//! (RFC 5084) en fait partie, pour choisir le chiffrement d'un message à ce correspondant, et
//! annonce le sien dans chaque signature ([`ours`]).

use const_oid::ObjectIdentifier;

use crate::ber;

/// `smimeCapabilities` (1.2.840.113549.1.9.15).
pub(crate) const SMIME_CAPABILITIES: ObjectIdentifier = ObjectIdentifier::new_unwrap("1.2.840.113549.1.9.15");

/// `id-aes256-GCM` (2.16.840.1.101.3.4.1.46) en DER.
const OID_AES256_GCM: &[u8] = &[0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x01, 0x2e];
/// `id-aes128-GCM` (2.16.840.1.101.3.4.1.6).
const OID_AES128_GCM: &[u8] = &[0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x01, 0x06];
/// `id-aes256-CBC` (2.16.840.1.101.3.4.1.42).
const OID_AES256_CBC: &[u8] = &[0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x01, 0x2a];
/// `id-aes128-CBC` (2.16.840.1.101.3.4.1.2).
const OID_AES128_CBC: &[u8] = &[0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x01, 0x02];

/// Capacités annoncées au plus : au-delà, la liste n'est pas lue (rien n'est annoncé).
const MAX_CAPABILITIES: usize = 64;

/// La valeur d'un attribut `SMIMECapabilities` (DER) annonce-t-elle AES-256-GCM ? Une liste
/// illisible ou démesurée n'annonce rien.
pub(crate) fn announces_aes256_gcm(value: &[u8]) -> bool {
    let Some((list, rest)) = ber::read(value) else { return false };
    if list.tag != 0x30 || !rest.is_empty() {
        return false;
    }
    let Some(capabilities) = ber::children(list.value) else { return false };
    capabilities.len() <= MAX_CAPABILITIES
        && capabilities.iter().any(|capability| {
            capability.tag == 0x30
                && ber::children(capability.value).and_then(|fields| fields.first().map(|oid| oid.whole == OID_AES256_GCM)).unwrap_or(false)
        })
}

/// Les capacités de Librix Mail (DER d'un `SMIMECapabilities`), par ordre de préférence :
/// AES-256-GCM et AES-128-GCM (lus depuis le lot G2b), puis AES-256-CBC et AES-128-CBC.
pub(crate) fn ours() -> Vec<u8> {
    let list: Vec<u8> = [OID_AES256_GCM, OID_AES128_GCM, OID_AES256_CBC, OID_AES128_CBC].iter().flat_map(|oid| ber::tlv(0x30, oid)).collect();
    ber::tlv(0x30, &list)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gc_capacites_lues_et_annoncees() {
        assert!(announces_aes256_gcm(&ours()), "Librix Mail annonce AES-256-GCM");
        let cbc_only = ber::tlv(0x30, &ber::tlv(0x30, OID_AES256_CBC));
        assert!(!announces_aes256_gcm(&cbc_only));
        let gcm128_only = ber::tlv(0x30, &ber::tlv(0x30, OID_AES128_GCM));
        assert!(!announces_aes256_gcm(&gcm128_only), "AES-128-GCM seul ne suffit pas : Librix Mail chiffre en AES-256-GCM");
        assert!(!announces_aes256_gcm(b""));
        assert!(!announces_aes256_gcm(&[0x30, 0x05, 0x30]), "liste tronquée");
        let mut trailing = ours();
        trailing.push(0);
        assert!(!announces_aes256_gcm(&trailing), "octets après la liste");
        let many: Vec<u8> = std::iter::repeat_n(ber::tlv(0x30, OID_AES256_CBC), MAX_CAPABILITIES + 1).flatten().collect();
        let mut too_many = many;
        too_many.extend(ber::tlv(0x30, OID_AES256_GCM));
        assert!(!announces_aes256_gcm(&ber::tlv(0x30, &too_many)), "liste démesurée");
    }
}
