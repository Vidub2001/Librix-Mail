//! Relances (lot RL) : « Me prévenir si pas de réponse » sur un message envoyé.
//!
//! Le suivi est gardé dans le cache chiffré, par compte et `Message-ID`, avec
//! son échéance, son objet et ses destinataires : il ne dépend pas de la copie
//! « Éléments envoyés » (Outlook.com la range lui-même, un dépôt peut attendre
//! le réseau). Une réponse est reconnue à `In-Reply-To` ou `References` d'un
//! message en cache du même compte (`Cache::has_reply`) ; elle annule le suivi.
//! L'échéance n'est surveillée que si Librix Mail tourne, comme « Plus tard ».

use mail_core::compose::Draft;
use mail_core::MessageId;
use serde::Serialize;

use crate::cache::{FollowUpRow, SentInfo};

/// Échéance la plus lointaine acceptée : un an et un jour.
const MAX_AHEAD: i64 = 366 * 86_400;
/// Destinataires gardés par relance.
const MAX_RECIPIENTS: usize = 50;
/// Longueur gardée de l'objet et de chaque destinataire, en caractères.
const MAX_TEXT: usize = 300;

/// Échéance acceptable : à venir, dans l'année.
#[must_use]
pub(crate) fn valid_due(due: i64, now: i64) -> bool {
    due > now && due <= now.saturating_add(MAX_AHEAD)
}

/// `Message-ID` sans chevrons ni espaces, comme dans le cache (`threads::ids`).
#[must_use]
pub(crate) fn bare_id(message_id: &str) -> String {
    message_id.trim().trim_start_matches('<').trim_end_matches('>').chars().filter(|c| !c.is_whitespace()).collect()
}

fn short(s: &str) -> String {
    s.chars().filter(|c| !c.is_control()).take(MAX_TEXT).collect()
}

fn recipients<'a>(list: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    list.into_iter().map(|a| short(a.trim())).filter(|a| !a.is_empty()).take(MAX_RECIPIENTS).collect()
}

/// Relance d'un message qui vient de partir : destinataires `To` et `Cc`, sans
/// les copies cachées.
#[must_use]
pub(crate) fn after_send(account: &str, message_id: &str, draft: &Draft, sent_at: i64, due: i64) -> FollowUpRow {
    FollowUpRow {
        account: account.to_owned(),
        message_id: bare_id(message_id),
        due,
        sent_at,
        subject: short(&draft.subject),
        recipients: recipients(draft.to.iter().chain(&draft.cc)),
    }
}

/// Relance d'un message déjà dans « Éléments envoyés ».
#[must_use]
pub(crate) fn from_sent(account: &str, info: &SentInfo, due: i64) -> FollowUpRow {
    FollowUpRow {
        account: account.to_owned(),
        message_id: info.message_id.clone(),
        due,
        sent_at: info.date,
        subject: short(&info.subject),
        recipients: recipients(&info.recipients),
    }
}

/// Relance en cours, telle que l'interface la reçoit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowUp {
    pub account_id: String,
    /// `Message-ID` sans chevrons.
    pub message_id: String,
    pub due: i64,
    pub sent_at: i64,
    pub subject: String,
    pub to: Vec<String>,
    /// Copie en cache du message envoyé, pour l'ouvrir ou y répondre ; absente
    /// tant qu'« Éléments envoyés » n'est pas relu (ou chez Outlook.com).
    pub sent_id: Option<MessageId>,
}

impl FollowUp {
    pub fn new(row: FollowUpRow, sent_id: Option<MessageId>) -> Self {
        Self {
            account_id: row.account,
            message_id: row.message_id,
            due: row.due,
            sent_at: row.sent_at,
            subject: row.subject,
            to: row.recipients,
            sent_id,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rl_echeance_a_venir_dans_l_annee() {
        let now = 1_000_000;
        assert!(valid_due(now + 3 * 86_400, now));
        assert!(valid_due(now + 366 * 86_400, now));
        assert!(!valid_due(now, now), "maintenant : déjà passée");
        assert!(!valid_due(now - 60, now));
        assert!(!valid_due(now + 367 * 86_400, now), "au-delà d'un an");
        // Aux limites : pas de dépassement de capacité (addition saturée).
        assert!(valid_due(i64::MAX, i64::MAX - 10));
        assert!(!valid_due(i64::MIN, 0));
    }

    #[test]
    fn rl_identifiant_comme_dans_le_cache() {
        assert_eq!(bare_id("<0a1b@example.fr>"), "0a1b@example.fr");
        assert_eq!(bare_id("  <a b@x.fr> "), "ab@x.fr");
        assert_eq!(bare_id("deja@nu.fr"), "deja@nu.fr");
    }

    #[test]
    fn rl_suivi_d_un_message_envoye() {
        let draft = Draft {
            to: vec!["marie@example.com".into(), " ".into()],
            cc: vec!["paul@example.com".into()],
            bcc: vec!["cache@example.com".into()],
            subject: "Devis\r\nBcc: x@y.z".into(),
            ..Draft::default()
        };
        let row = after_send("a1", "<id@moi.fr>", &draft, 100, 500);
        assert_eq!(row.message_id, "id@moi.fr");
        assert_eq!(row.recipients, ["marie@example.com", "paul@example.com"], "sans copie cachée ni adresse vide");
        assert_eq!(row.subject, "DevisBcc: x@y.z", "sans caractère de contrôle");
        let long = Draft { to: (0..80).map(|i| format!("p{i}@x.fr")).collect(), subject: "é".repeat(500), ..Draft::default() };
        let row = after_send("a1", "<id@moi.fr>", &long, 100, 500);
        assert_eq!((row.recipients.len(), row.subject.chars().count()), (MAX_RECIPIENTS, MAX_TEXT));
    }
}
