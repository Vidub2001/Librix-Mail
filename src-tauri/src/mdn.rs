//! Accusés de lecture (lot AR, RFC 8098) : demande lue dans un message reçu,
//! et ce qui doit faire hésiter avant d'y répondre sans demander (§ 2.1).

use mail_core::compose::{self, Draft, OutgoingDisposition};
use mail_core::Message;

/// Mot-clé posé sur un message dont l'accusé est envoyé ou refusé (RFC 3503) :
/// la question n'est plus posée, ici ni dans Thunderbird.
pub(crate) const SENT_KEYWORD: &str = "$MDNSent";

/// Demande d'accusé portée par un message reçu : l'adresse où l'envoyer
/// (vide s'il n'y en a pas) et la raison d'être prudent (vide si aucune).
///
/// Prudence (RFC 8098 § 2.1) : l'adresse de la demande n'est pas celle qui a
/// envoyé le message (`Return-Path`, ajouté par le serveur de réception) ni
/// celle de `From`, ou la demande vise plusieurs adresses (`several`), ou
/// l'expéditeur n'est pas authentifié par le serveur de réception (DMARC ou
/// DKIM aligné, audit S9 : `unverified`). L'interface ne répond alors jamais
/// d'elle-même, même réglée sur « Toujours » ; `send_receipt` le refuse aussi.
pub(crate) fn request(raw: &[u8]) -> (String, &'static str) {
    let Some(value) = compose::header_value(raw, "Disposition-Notification-To") else {
        return (String::new(), "");
    };
    let addresses = compose::parse_address_list(&value);
    let Some(first) = addresses.first() else {
        return (String::new(), "");
    };
    if addresses.len() > 1 {
        return (first.clone(), "several");
    }
    let same = |header: &str| {
        let found = compose::header_value(raw, header).map_or_default(|v| compose::parse_address_list(&v));
        matches!(found.as_slice(), [one] if one.eq_ignore_ascii_case(first))
    };
    let check = if !same("Return-Path") || !same("From") {
        "return-path"
    } else if !crate::authres::authenticated(raw) {
        UNVERIFIED
    } else {
        ""
    };
    (first.clone(), check)
}

/// Expéditeur non authentifié (audit S9) : accusé demandé à l'utilisateur.
pub(crate) const UNVERIFIED: &str = "unverified";

/// Longueur de l'objet repris dans l'accusé (audit S9) : l'expéditeur l'a
/// écrit, l'accusé ne doit pas servir à faire passer son texte.
const MAX_SUBJECT: usize = 80;

/// Accusés envoyés sans demander (« Toujours ») par heure et par compte (audit
/// S9) ; au-delà, l'utilisateur est consulté.
pub(crate) const MAX_AUTOMATIC_PER_HOUR: usize = 10;

/// Envois automatiques récents : (compte, heure en secondes).
static AUTOMATIC: std::sync::Mutex<Vec<(String, i64)>> = std::sync::Mutex::new(Vec::new());

/// Un accusé automatique de plus est-il permis pour `account` à `now` ?
/// Rien n'est noté : voir [`note_automatic`], appelé une fois l'accusé parti.
pub(crate) fn automatic_allowed(account: &str, now: i64) -> bool {
    let mut sent = AUTOMATIC.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    sent.retain(|(_, at)| now.saturating_sub(*at) < 3600);
    sent.iter().filter(|(a, _)| a == account).count() < MAX_AUTOMATIC_PER_HOUR
}

/// Note un accusé automatique envoyé pour `account` à `now`.
pub(crate) fn note_automatic(account: &str, now: i64) {
    AUTOMATIC.lock().unwrap_or_else(std::sync::PoisonError::into_inner).push((account.to_string(), now));
}

/// Accusé de lecture du message `message`, reçu sur le compte `account_email`.
///
/// # Errors
///
/// Le message ne demande pas d'accusé, ou la demande appelle la prudence
/// (voir [`request`]) alors que l'envoi n'a pas été voulu par l'utilisateur.
pub(crate) fn report(message: &Message, account_email: &str, automatic: bool) -> Result<Draft, String> {
    if message.receipt_to.trim().is_empty() {
        return Err(tr!("Ce message ne demande pas d'accusé de lecture.").into());
    }
    if automatic && !message.receipt_check.is_empty() {
        return Err(tr!("Accusé de lecture à confirmer : l'adresse demandée n'est pas celle de l'expéditeur.").into());
    }
    let subject = message.summary.subject.trim();
    let subject = if subject.is_empty() {
        tr!("(sans objet)").to_string()
    } else if subject.chars().count() > MAX_SUBJECT {
        format!("{}…", subject.chars().take(MAX_SUBJECT).collect::<String>())
    } else {
        subject.to_string()
    };
    let sentence = tr!(
        "Votre message « {subject} » a été affiché par {who}. Cela ne garantit pas qu'il a été lu ou compris.",
        subject = subject,
        who = account_email
    );
    Ok(Draft {
        to: vec![message.receipt_to.clone()],
        subject: tr!("Accusé de lecture : {subject}", subject = subject),
        html: format!("<p>{}</p>", crate::xml::escape(&sentence)),
        disposition: Some(OutgoingDisposition {
            final_recipient: account_email.to_string(),
            original_message_id: message.message_id.clone(),
            automatic,
        }),
        ..Draft::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(headers: &str) -> Vec<u8> {
        format!("{headers}Subject: essai\r\n\r\ncorps\r\n").into_bytes()
    }

    #[test]
    fn ar_demande_lue_et_prudence() {
        assert_eq!(request(&raw("From: a@x.fr\r\n")), (String::new(), ""), "pas de demande");
        let signed = "Authentication-Results: mx.y.fr; dkim=pass header.d=x.fr; dmarc=pass header.from=x.fr\r\n";
        assert_eq!(
            request(&raw(&format!(
                "{signed}Return-Path: <Marie@X.fr>\r\nFrom: marie@x.fr\r\nDisposition-Notification-To: Marie <marie@x.fr>\r\n"
            ))),
            ("marie@x.fr".into(), ""),
            "même adresse que l'envoi, casse ignorée"
        );
        // Audit S9 : enveloppe et demande à l'adresse d'un tiers, From différent.
        assert_eq!(
            request(&raw(&format!("{signed}Return-Path: <tiers@z.fr>\r\nFrom: marie@x.fr\r\nDisposition-Notification-To: tiers@z.fr\r\n"))),
            ("tiers@z.fr".into(), "return-path")
        );
        // Audit S9 : expéditeur non authentifié par le serveur de réception.
        assert_eq!(
            request(&raw("Return-Path: <marie@x.fr>\r\nFrom: marie@x.fr\r\nDisposition-Notification-To: marie@x.fr\r\n")),
            ("marie@x.fr".into(), UNVERIFIED)
        );
        assert_eq!(
            request(&raw("Return-Path: <bounce@liste.fr>\r\nDisposition-Notification-To: marie@x.fr\r\n")),
            ("marie@x.fr".into(), "return-path")
        );
        assert_eq!(request(&raw("Disposition-Notification-To: marie@x.fr\r\n")), ("marie@x.fr".into(), "return-path"), "sans Return-Path");
        assert_eq!(request(&raw("Return-Path: <a@x.fr>\r\nDisposition-Notification-To: a@x.fr, b@y.fr\r\n")), ("a@x.fr".into(), "several"));
        assert_eq!(request(&raw("Disposition-Notification-To: pas une adresse\r\n")), (String::new(), ""));
    }

    #[test]
    fn ar_accuse_prepare() {
        let mut m = Message::default();
        m.summary.subject = "Devis <urgent>".into();
        m.message_id = "<lu@x.fr>".into();
        assert!(report(&m, "moi@y.fr", false).is_err(), "pas de demande");
        m.receipt_to = "marie@x.fr".into();
        let d = report(&m, "moi@y.fr", false).unwrap();
        assert_eq!(d.to, ["marie@x.fr"]);
        assert!(d.subject.contains("Devis <urgent>"), "objet repris : {}", d.subject);
        // Audit S9 : objet repris coupé.
        let mut long = m.clone();
        long.summary.subject = "x".repeat(500);
        let d2 = report(&long, "moi@y.fr", false).unwrap();
        assert!(d2.subject.chars().count() < 120, "{}", d2.subject);
        assert!(d.html.contains("Devis &lt;urgent&gt;"), "texte échappé : {}", d.html);
        let disposition = d.disposition.unwrap();
        assert_eq!((disposition.final_recipient.as_str(), disposition.original_message_id.as_str()), ("moi@y.fr", "<lu@x.fr>"));
        assert!(!disposition.automatic);
        // Envoi automatique refusé quand la demande appelle la prudence.
        m.receipt_check = "return-path".into();
        assert!(report(&m, "moi@y.fr", true).is_err(), "à confirmer");
        assert!(report(&m, "moi@y.fr", false).is_ok(), "envoi voulu par l'utilisateur");
    }
    #[test]
    fn s9_accuses_automatiques_plafonnes() {
        let now = 1_800_000_000;
        for _ in 0..MAX_AUTOMATIC_PER_HOUR {
            assert!(automatic_allowed("s9-a", now));
            note_automatic("s9-a", now);
        }
        assert!(!automatic_allowed("s9-a", now + 10), "plafond atteint");
        assert!(automatic_allowed("s9-b", now + 10), "par compte");
        assert!(automatic_allowed("s9-a", now + 3601), "une heure après");
    }
}
