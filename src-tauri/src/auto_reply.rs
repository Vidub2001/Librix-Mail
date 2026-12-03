//! Absence répondue par Librix Mail (lot AC), pour les comptes dont le
//! serveur n'a pas de répondeur (pas de `ManageSieve`, comptes `OAuth2`).
//!
//! Librix Mail répond lui-même aux nouveaux messages de la boîte de
//! réception, tant qu'il est ouvert (même réduit dans la barre des tâches).
//! Garde-fous, d'après la RFC 3834 (réponses automatiques) :
//! - une seule réponse par expéditeur pendant toute l'absence ;
//! - seulement aux contacts et aux adresses auxquelles l'utilisateur a déjà écrit ;
//! - jamais à un message automatique (`Auto-Submitted`), à une liste de
//!   diffusion ou un envoi groupé (`List-*`, `Precedence`), à une adresse de
//!   robot (`noreply`, `mailer-daemon`…), à un message où l'adresse du compte
//!   n'est ni en « À » ni en « Cc », à un message indésirable ou dont
//!   l'expéditeur a échoué à l'authentification (DMARC, SPF) ;
//! - la réponse porte `Auto-Submitted: auto-replied` et répond au message
//!   (`In-Reply-To`), et une copie est gardée dans « Éléments envoyés » ;
//! - au plus [`MAX_PER_HOUR`] réponses par heure et par compte.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use mail_core::compose::{self, Draft};
use mail_core::{FolderRole, MessageId};
use serde::{Deserialize, Serialize};

use crate::cache::Cache;
use crate::router::{lock_cache, Router};
use crate::sieve::{self, Absence, AbsenceState};

/// Réponses envoyées au plus par heure et par compte : garde-fou contre une boucle.
pub(crate) const MAX_PER_HOUR: usize = 30;
/// Longueur de l'objet reçu repris dans l'objet de la réponse.
const MAX_SUBJECT: usize = 120;
/// Mot-clé d'un message classé indésirable (RFC 5788).
const JUNK_KEYWORD: &str = "$Junk";
/// En-têtes d'une liste de diffusion (RFC 2369, RFC 2919).
const LIST_HEADERS: [&str; 7] = ["List-Id", "List-Post", "List-Unsubscribe", "List-Help", "List-Subscribe", "List-Owner", "List-Archive"];
/// Parties locales d'adresses de robots, auxquelles on ne répond jamais.
const ROBOTS: [&str; 10] =
    ["noreply", "no-reply", "donotreply", "do-not-reply", "mailer-daemon", "postmaster", "bounce", "bounces", "listserv", "majordomo"];

/// Absence d'un compte répondue par Librix Mail, gardée dans le cache chiffré.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct AppAbsence {
    pub absence: Absence,
    /// Mise en route (secondes Unix) : un message reçu avant n'a pas de réponse.
    pub since: i64,
}

impl AppAbsence {
    /// Répond-elle le jour `today` (`AAAA-MM-JJ`) ? Pas avant son premier jour, ni après son dernier.
    pub(crate) fn answers_on(&self, today: &str) -> bool {
        let a = &self.absence;
        a.enabled && (a.start.is_empty() || a.start.as_str() <= today) && (a.end.is_empty() || today <= a.end.as_str())
    }
}

/// Réponse déjà partie pendant l'absence, telle que l'interface la montre.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Replied {
    pub email: String,
    pub name: String,
    /// Heure de l'envoi (secondes Unix).
    pub at: i64,
}

/// Réglages enregistrés : `wanted` vérifié, et s'il s'agit d'une nouvelle
/// absence (`true` : la liste des expéditeurs répondus repart de zéro). Une
/// absence remise en route, ou dont le premier jour change, est nouvelle.
///
/// # Errors
///
/// Réglages invalides (message à afficher).
pub(crate) fn update(before: Option<&AppAbsence>, wanted: Absence, now: i64) -> Result<(AppAbsence, bool), String> {
    let mut absence = sieve::checked(wanted)?;
    absence.previous.clear();
    let fresh = absence.enabled && before.is_none_or(|b| !b.absence.enabled || b.absence.start != absence.start);
    let since = match before {
        Some(b) if !fresh => b.since,
        _ => now,
    };
    Ok((AppAbsence { absence, since }, fresh))
}

/// Pourquoi un message reçu n'a pas de réponse.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Skip {
    /// Reçu avant la mise en route de l'absence.
    Before,
    /// Message lui-même automatique (`Auto-Submitted`, `X-Auto-Response-Suppress`).
    Automatic,
    /// Liste de diffusion ou envoi groupé.
    List,
    /// Expéditeur absent, multiple, ou robot (`noreply`, enveloppe vide).
    Robot,
    /// Message envoyé depuis l'adresse du compte.
    Own,
    /// L'adresse du compte n'est ni en « À » ni en « Cc ».
    NotAddressed,
    /// Expéditeur en échec d'authentification (DMARC, SPF).
    Unverified,
}

/// Message reçu auquel répondre.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Incoming {
    pub email: String,
    pub name: String,
    pub subject: String,
    pub message_id: String,
    pub references: String,
}

/// Valeur d'un en-tête, sans paramètres ni commentaire, en minuscules.
fn token(raw: &[u8], header: &str) -> Option<String> {
    compose::header_value(raw, header).map(|v| v.split([';', '(']).next().unwrap_or_default().trim().to_ascii_lowercase())
}

/// Adresse de robot : partie locale connue, ou `owner-…` et `…-request` des listes.
fn robot(email: &str) -> bool {
    let local = email.split('@').next().unwrap_or_default().to_ascii_lowercase();
    ROBOTS.contains(&local.as_str()) || local.starts_with("owner-") || local.ends_with("-request")
}

/// Examine un message reçu sur le compte d'adresse `own` (`raw`, reçu à
/// `received`) pour une absence mise en route à `since`.
///
/// # Errors
///
/// La raison de ne pas répondre.
pub(crate) fn examine(raw: &[u8], own: &str, received: i64, since: i64) -> Result<Incoming, Skip> {
    if received < since {
        return Err(Skip::Before);
    }
    if token(raw, "Auto-Submitted").is_some_and(|v| v != "no") {
        return Err(Skip::Automatic);
    }
    let suppress = compose::header_value(raw, "X-Auto-Response-Suppress").unwrap_or_default().to_ascii_lowercase();
    if suppress.split(',').any(|v| matches!(v.trim(), "all" | "oof" | "autoreply")) {
        return Err(Skip::Automatic);
    }
    if token(raw, "Precedence").is_some_and(|v| matches!(v.as_str(), "bulk" | "list" | "junk")) {
        return Err(Skip::List);
    }
    if LIST_HEADERS.iter().any(|h| compose::header_value(raw, h).is_some()) {
        return Err(Skip::List);
    }
    // Enveloppe vide : avis de non-remise ou autre message automatique.
    if compose::header_value(raw, "Return-Path").is_some_and(|v| v.trim() == "<>") {
        return Err(Skip::Robot);
    }
    let from = compose::header_value(raw, "From").map_or_default(|v| compose::parse_address_list(&v));
    let [email] = from.as_slice() else { return Err(Skip::Robot) };
    let email = email.trim().to_string();
    if !email.contains('@') || robot(&email) {
        return Err(Skip::Robot);
    }
    let own = own.trim();
    if email.eq_ignore_ascii_case(own) {
        return Err(Skip::Own);
    }
    let addressed = ["To", "Cc"]
        .iter()
        .filter_map(|h| compose::header_value(raw, h))
        .flat_map(|v| compose::parse_address_list(&v))
        .any(|a| a.trim().eq_ignore_ascii_case(own));
    if !addressed {
        return Err(Skip::NotAddressed);
    }
    if !crate::authres::verdict(raw).is_empty() {
        return Err(Skip::Unverified);
    }
    let parsed = crate::mimeparse::parse(raw);
    Ok(Incoming {
        email,
        name: parsed.from_name,
        subject: parsed.subject,
        message_id: compose::header_value(raw, "Message-ID").unwrap_or_default().trim().to_string(),
        references: compose::header_value(raw, "References").unwrap_or_default().trim().to_string(),
    })
}

/// Réponse d'absence au message `to`.
pub(crate) fn reply(to: &Incoming, absence: &Absence) -> Draft {
    let subject = if absence.subject.trim().is_empty() {
        let original = to.subject.trim();
        let original = if original.is_empty() {
            tr!("(sans objet)").to_string()
        } else if original.chars().count() > MAX_SUBJECT {
            format!("{}…", original.chars().take(MAX_SUBJECT).collect::<String>())
        } else {
            original.to_string()
        };
        tr!("Réponse automatique : {subject}", subject = original)
    } else {
        absence.subject.trim().to_string()
    };
    let lines: Vec<String> = absence.message.replace("\r\n", "\n").split('\n').map(crate::xml::escape).collect();
    let nonempty = |s: &String| (!s.trim().is_empty()).then(|| s.clone());
    Draft {
        to: vec![to.email.clone()],
        subject,
        html: format!("<p>{}</p>", lines.join("<br>")),
        plain_text: true,
        in_reply_to: nonempty(&to.message_id),
        references: nonempty(&to.references),
        auto_reply: true,
        ..Draft::default()
    }
}

/// Réponses récentes : (compte, heure en secondes).
static RECENT: Mutex<Vec<(String, i64)>> = Mutex::new(Vec::new());

/// Une réponse de plus est-elle permise pour `account` à `now` ? Rien n'est noté.
fn allowed(account: &str, now: i64) -> bool {
    let mut recent = RECENT.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    recent.retain(|(_, at)| now.saturating_sub(*at) < 3600);
    recent.iter().filter(|(a, _)| a == account).count() < MAX_PER_HOUR
}

fn note_sent(account: &str, now: i64) {
    RECENT.lock().unwrap_or_else(std::sync::PoisonError::into_inner).push((account.to_string(), now));
}

/// Absence de `account` gardée dans le cache, s'il en a une.
fn load(cache: &Mutex<Cache>, account: &str) -> Result<Option<AppAbsence>, String> {
    Ok(lock_cache(cache).app_absence(account)?.and_then(|data| serde_json::from_str(&data).ok()))
}

/// État de l'absence répondue par Librix Mail pour `account` ; `reason` dit
/// pourquoi le serveur ne répond pas lui-même.
///
/// # Errors
///
/// Cache illisible.
pub(crate) fn state(cache: &Mutex<Cache>, account: &str, reason: String) -> Result<AbsenceState, String> {
    let away = load(cache, account)?.unwrap_or_else(|| AppAbsence { absence: Absence { days: 7, ..Absence::default() }, since: 0 });
    let replied = lock_cache(cache).absence_replies(account)?.into_iter().map(|(email, name, at)| Replied { email, name, at }).collect();
    Ok(AbsenceState {
        available: true,
        reason,
        active: away.absence.enabled,
        absence: away.absence,
        other_active: String::new(),
        responder: sieve::Responder::App,
        replied,
    })
}

/// Enregistre l'absence de `account` répondue par Librix Mail.
///
/// # Errors
///
/// Réglages invalides, cache illisible.
pub(crate) fn save(cache: &Mutex<Cache>, account: &str, wanted: Absence, now: i64) -> Result<(), String> {
    let before = load(cache, account)?;
    let (away, fresh) = update(before.as_ref(), wanted, now)?;
    let data = serde_json::to_string(&away).map_err(|e| e.to_string())?;
    lock_cache(cache).set_app_absence(account, Some(&data), fresh)?;
    Ok(())
}

/// Le serveur du compte répond lui-même : l'absence de Librix Mail est
/// retirée, pour qu'un expéditeur ne reçoive jamais deux réponses.
///
/// # Errors
///
/// Cache illisible.
pub(crate) fn retire(cache: &Mutex<Cache>, account: &str) -> Result<(), String> {
    let mut c = lock_cache(cache);
    if c.app_absence(account)?.is_some() {
        c.set_app_absence(account, None, true)?;
    }
    Ok(())
}

/// Adresses connues, en minuscules : contacts du carnet (groupes exclus) et
/// adresses auxquelles l'utilisateur a déjà écrit.
fn correspondents(cache: &Arc<Mutex<Cache>>) -> HashSet<String> {
    let contacts = crate::pim::contacts(cache).unwrap_or_else(|e| {
        crate::diag::report(&e);
        Vec::new()
    });
    let collected = lock_cache(cache).collected_addresses().unwrap_or_else(|e| {
        crate::diag::report(&e);
        Vec::new()
    });
    contacts
        .into_iter()
        .filter(|c| !c.group)
        .flat_map(|c| c.emails)
        .chain(collected.into_iter().map(|a| a.email))
        .map(|e| e.trim().to_lowercase())
        .collect()
}

/// Absences qui répondent aujourd'hui, par compte.
fn active_today(cache: &Mutex<Cache>) -> HashMap<String, AppAbsence> {
    let accounts = lock_cache(cache).app_absence_accounts().unwrap_or_default();
    if accounts.is_empty() {
        return HashMap::new();
    }
    let today = jiff::Zoned::now().date().to_string();
    accounts
        .into_iter()
        .filter_map(|account| load(cache, &account).ok().flatten().filter(|a| a.answers_on(&today)).map(|a| (account, a)))
        .collect()
}

/// Répond aux nouveaux messages `ids` des boîtes de réception, pour les
/// comptes dont l'absence répond aujourd'hui. Rend le nombre de réponses parties.
pub(crate) fn answer(router: &Router, cache: &Arc<Mutex<Cache>>, ids: &[MessageId], now: i64) -> u32 {
    let active = active_today(cache);
    if active.is_empty() {
        return 0;
    }
    let mut known: Option<HashSet<String>> = None;
    let mut sent = 0;
    for &id in ids {
        let Ok(folder_id) = router.message_location(id) else { continue };
        let Some((account, _)) = folder_id.split_once(':') else { continue };
        let Some(away) = active.get(account) else { continue };
        if router.folder(&folder_id).map(|f| f.role) != Some(FolderRole::Inbox) {
            continue;
        }
        let Some(config) = router.config(account) else { continue };
        let raw = match router.fetch_raw(id) {
            Ok(raw) => raw,
            Err(e) => {
                crate::diag::report(&format_args!("réponse d'absence : message illisible ({e})"));
                continue;
            }
        };
        if mail_core::keywords::contains(&raw.flags.keywords, JUNK_KEYWORD) {
            continue;
        }
        let Ok(incoming) = examine(&raw.bytes, &config.email, raw.internal_date, away.since) else { continue };
        if !known.get_or_insert_with(|| correspondents(cache)).contains(&incoming.email.to_lowercase()) {
            continue;
        }
        if !allowed(account, now) {
            crate::diag::report(&format_args!("réponses d'absence de « {} » : plafond horaire atteint", config.name));
            continue;
        }
        match lock_cache(cache).claim_absence_reply(account, &incoming.email, &incoming.name, now) {
            Ok(true) => {}
            Ok(false) => continue,
            Err(e) => {
                crate::diag::report(&e);
                continue;
            }
        }
        match router.send(account, &reply(&incoming, &away.absence), None, &[], None) {
            Ok(_) => {
                note_sent(account, now);
                sent += 1;
            }
            Err(e) => {
                crate::diag::report(&format_args!("réponse d'absence impossible : {e}"));
                if let Err(e) = lock_cache(cache).release_absence_reply(account, &incoming.email) {
                    crate::diag::report(&e);
                }
            }
        }
    }
    sent
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIGNED: &str = "Authentication-Results: mx.moi.fr; dkim=pass header.d=x.fr; dmarc=pass header.from=x.fr\r\n";

    fn raw(headers: &str) -> Vec<u8> {
        format!("{headers}Subject: =?utf-8?q?R=C3=A9union?=\r\nMessage-ID: <m1@x.fr>\r\nReferences: <m0@x.fr>\r\n\r\ncorps\r\n")
            .into_bytes()
    }

    fn plain(extra: &str) -> Vec<u8> {
        raw(&format!("{SIGNED}From: Marie <marie@x.fr>\r\nTo: Moi <moi@y.fr>\r\n{extra}"))
    }

    #[test]
    fn ac_message_ordinaire_accepte() {
        let got = examine(&plain(""), "Moi@Y.fr", 200, 100).unwrap();
        assert_eq!((got.email.as_str(), got.name.as_str(), got.subject.as_str()), ("marie@x.fr", "Marie", "Réunion"));
        assert_eq!((got.message_id.as_str(), got.references.as_str()), ("<m1@x.fr>", "<m0@x.fr>"));
        // En copie seulement : accepté aussi ; sans authentification notée : accepté.
        let cc = raw("From: marie@x.fr\r\nTo: equipe@y.fr\r\nCc: moi@y.fr\r\n");
        assert!(examine(&cc, "moi@y.fr", 200, 100).is_ok());
    }

    #[test]
    fn ac_messages_sans_reponse() {
        let skip = |r: &[u8]| examine(r, "moi@y.fr", 200, 100).err();
        assert_eq!(examine(&plain(""), "moi@y.fr", 99, 100).err(), Some(Skip::Before));
        assert_eq!(skip(&plain("Auto-Submitted: auto-replied\r\n")), Some(Skip::Automatic));
        assert_eq!(skip(&plain("Auto-Submitted: auto-generated; owner-email=\"x@x.fr\"\r\n")), Some(Skip::Automatic));
        assert!(examine(&plain("Auto-Submitted: No\r\n"), "moi@y.fr", 200, 100).is_ok(), "« no » : écrit par une personne");
        assert_eq!(skip(&plain("X-Auto-Response-Suppress: DR, OOF\r\n")), Some(Skip::Automatic));
        assert_eq!(skip(&plain("Precedence: Bulk\r\n")), Some(Skip::List));
        assert_eq!(skip(&plain("List-Id: <liste.x.fr>\r\n")), Some(Skip::List));
        assert_eq!(skip(&plain("List-Unsubscribe: <mailto:u@x.fr>\r\n")), Some(Skip::List));
        assert_eq!(skip(&plain("Return-Path: <>\r\n")), Some(Skip::Robot));
        assert_eq!(skip(&raw(&format!("{SIGNED}From: No-Reply@x.fr\r\nTo: moi@y.fr\r\n"))), Some(Skip::Robot));
        assert_eq!(skip(&raw("From: MAILER-DAEMON@x.fr\r\nTo: moi@y.fr\r\n")), Some(Skip::Robot));
        assert_eq!(skip(&raw("From: liste-request@x.fr\r\nTo: moi@y.fr\r\n")), Some(Skip::Robot));
        assert_eq!(skip(&raw("From: a@x.fr, b@x.fr\r\nTo: moi@y.fr\r\n")), Some(Skip::Robot));
        assert_eq!(skip(&raw("To: moi@y.fr\r\n")), Some(Skip::Robot));
        assert_eq!(skip(&raw("From: moi@y.fr\r\nTo: moi@y.fr\r\n")), Some(Skip::Own));
        assert_eq!(skip(&raw("From: marie@x.fr\r\nTo: equipe@y.fr\r\n")), Some(Skip::NotAddressed));
        let refused = "Authentication-Results: mx.moi.fr; spf=fail smtp.mailfrom=x.fr; dmarc=fail header.from=x.fr\r\n";
        assert_eq!(skip(&raw(&format!("{refused}From: marie@x.fr\r\nTo: moi@y.fr\r\n"))), Some(Skip::Unverified));
    }

    #[test]
    fn ac_reponse_construite() {
        let to = examine(&plain(""), "moi@y.fr", 200, 100).unwrap();
        let absence = Absence { enabled: true, message: "Absent jusqu'au 5.\n<Merci> & à bientôt".into(), ..Absence::default() };
        let d = reply(&to, &absence);
        assert_eq!(d.to, vec!["marie@x.fr".to_string()]);
        assert_eq!(d.subject, "Réponse automatique : Réunion");
        assert_eq!(d.html, "<p>Absent jusqu'au 5.<br>&lt;Merci&gt; &amp; à bientôt</p>");
        assert_eq!((d.in_reply_to.as_deref(), d.references.as_deref()), (Some("<m1@x.fr>"), Some("<m0@x.fr>")));
        assert!(d.auto_reply && d.plain_text && !d.read_receipt);
        let named = Absence { subject: "  En congés  ".into(), ..absence };
        assert_eq!(reply(&to, &named).subject, "En congés");
        let long = Incoming { subject: "é".repeat(300), ..to };
        assert_eq!(reply(&long, &Absence::default()).subject.chars().count(), "Réponse automatique : ".chars().count() + MAX_SUBJECT + 1);
    }

    #[test]
    fn ac_nouvelle_absence_et_dates() {
        let on = Absence { enabled: true, message: "Absent.".into(), start: "2026-12-20".into(), ..Absence::default() };
        let (first, fresh) = update(None, on.clone(), 1000).unwrap();
        assert!(fresh);
        assert_eq!(first.since, 1000);
        // Message modifié : même absence, même liste.
        let (same, fresh) = update(Some(&first), Absence { message: "Autre texte.".into(), ..on.clone() }, 2000).unwrap();
        assert!(!fresh);
        assert_eq!(same.since, 1000);
        // Premier jour changé : nouvelle absence.
        let (moved, fresh) = update(Some(&same), Absence { start: "2026-12-21".into(), ..on.clone() }, 3000).unwrap();
        assert!(fresh);
        assert_eq!(moved.since, 3000);
        // Arrêtée puis remise en route : nouvelle absence.
        let (off, fresh) = update(Some(&moved), Absence { enabled: false, ..on.clone() }, 4000).unwrap();
        assert!(!fresh);
        let (_, fresh) = update(Some(&off), on.clone(), 5000).unwrap();
        assert!(fresh);
        // Réglages vérifiés comme pour Sieve.
        assert!(update(None, Absence { enabled: true, ..Absence::default() }, 0).is_err());

        let away = AppAbsence { absence: Absence { end: "2026-12-31".into(), ..on }, since: 0 };
        assert!(!away.answers_on("2026-12-19"));
        assert!(away.answers_on("2026-12-20"));
        assert!(away.answers_on("2026-12-31"));
        assert!(!away.answers_on("2027-01-01"));
        assert!(!AppAbsence { absence: Absence { enabled: false, ..away.absence }, since: 0 }.answers_on("2026-12-25"));
    }

    #[test]
    fn ac_plafond_horaire() {
        let account = "ac-plafond";
        for i in 0..MAX_PER_HOUR {
            assert!(allowed(account, 10_000));
            note_sent(account, 10_000 + i64::try_from(i).unwrap());
        }
        assert!(!allowed(account, 10_100));
        assert!(allowed("ac-autre-compte", 10_100));
        assert!(allowed(account, 10_000 + 3_600 + 100), "une heure plus tard");
    }
}
