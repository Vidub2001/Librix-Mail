//! Réponse d'absence d'Outlook.com (lot AB2) : réglage `automaticRepliesSetting`
//! de la boîte, lu et écrit par l'API du service. Outlook.com répond alors
//! lui-même, une fois par expéditeur, même quand Librix Mail est fermé.
//!
//! - Jeton à part (autorisation `MailboxSettings.ReadWrite`), tiré du jeton
//!   du courrier ; une connexion antérieure à ce lot doit être refaite. En
//!   attendant, Librix Mail répond lui-même (lot AC).
//! - Dates : premier jour à 0 h et lendemain du dernier jour à 0 h, heure de
//!   cet ordinateur, envoyées en UTC. Sans dernier jour, le service exigeant
//!   une fin, l'absence court jusqu'au [`OPEN_END`], lu ensuite comme « sans fin ».
//! - Le service n'a pas d'objet de réponse (il reprend celui du message reçu)
//!   ni de délai entre deux réponses : ces réglages ne servent pas ici.

use jiff::civil::{Date, DateTime};
use jiff::tz::TimeZone;
use jiff::{Timestamp, ToSpan};

use crate::json::Json;
use crate::o365::{call, API};
use crate::sieve::{self, Absence, AbsenceState, Problem};

/// Dernier jour écrit pour une absence sans fin.
const OPEN_END: &str = "2099-12-31";

/// Texte du message en HTML : lignes échappées, séparées par `<br>`.
fn html_of(text: &str) -> String {
    let lines: Vec<String> = text.replace("\r\n", "\n").split('\n').map(crate::xml::escape).collect();
    format!("<html><body><div>{}</div></body></html>", lines.join("<br>"))
}

/// Début du jour `day` (`AAAA-MM-JJ`) dans le fuseau `tz`, en UTC (`AAAA-MM-JJTHH:MM:SS`).
fn day_start_utc(day: Date, tz: &TimeZone) -> Option<String> {
    let zoned = day.at(0, 0, 0, 0).to_zoned(tz.clone()).ok()?;
    Some(zoned.timestamp().to_zoned(TimeZone::UTC).datetime().strftime("%Y-%m-%dT%H:%M:%S").to_string())
}

/// `{ dateTime, timeZone: "UTC" }`.
fn utc(date_time: String) -> Json {
    Json::obj([("dateTime", date_time.into()), ("timeZone", "UTC".into())])
}

/// Réglage à écrire pour l'absence `a` (déjà vérifiée), dans le fuseau `tz`, à `now`.
pub(crate) fn to_setting(a: &Absence, tz: &TimeZone, now: Timestamp) -> Json {
    let audience = if a.contacts_only { "contactsOnly" } else { "all" };
    let message = html_of(&a.message);
    let mut setting = Json::obj([
        ("status", "disabled".into()),
        ("externalAudience", audience.into()),
        ("internalReplyMessage", message.clone().into()),
        ("externalReplyMessage", message.into()),
    ]);
    if !a.enabled {
        return setting;
    }
    let start = a.start.parse::<Date>().ok();
    let end = a.end.parse::<Date>().ok();
    if start.is_none() && end.is_none() {
        setting.set("status", "alwaysEnabled".into());
        return setting;
    }
    let begin = start
        .and_then(|d| day_start_utc(d, tz))
        .unwrap_or_else(|| now.to_zoned(TimeZone::UTC).datetime().strftime("%Y-%m-%dT%H:%M:%S").to_string());
    let last = end.or_else(|| OPEN_END.parse().ok()).unwrap_or(Date::MAX);
    let finish = last.checked_add(1.day()).ok().and_then(|d| day_start_utc(d, tz)).unwrap_or_else(|| format!("{OPEN_END}T23:59:59"));
    setting.set("status", "scheduled".into());
    setting.set("scheduledStartDateTime", utc(begin));
    setting.set("scheduledEndDateTime", utc(finish));
    setting
}

/// Instant `{ dateTime, timeZone }` lu dans le réglage, dans le fuseau `tz`
/// de cet ordinateur ; un fuseau inconnu est pris pour celui de cet ordinateur.
fn local_of(value: &Json, tz: &TimeZone) -> Option<DateTime> {
    let text = value.get("dateTime").text();
    // Partie fractionnaire (`.0000000`) ignorée.
    let civil: DateTime = text.split('.').next()?.parse().ok()?;
    let zone = value.get("timeZone").text();
    let source = if zone.eq_ignore_ascii_case("UTC") { Some(TimeZone::UTC) } else { TimeZone::get(zone).ok() };
    match source {
        Some(source) => Some(civil.to_zoned(source).ok()?.with_time_zone(tz.clone()).datetime()),
        None => Some(civil),
    }
}

/// Absence lue dans le réglage `s` du service, dans le fuseau `tz`.
pub(crate) fn from_setting(s: &Json, tz: &TimeZone) -> Absence {
    let status = s.get("status").text();
    let mut message = s.get("externalReplyMessage").text();
    if message.trim().is_empty() {
        message = s.get("internalReplyMessage").text();
    }
    let mut a = Absence {
        enabled: matches!(status, "alwaysEnabled" | "scheduled"),
        message: mail_core::compose::html_to_text(message).trim().to_string(),
        contacts_only: s.get("externalAudience").text() == "contactsOnly",
        days: 7,
        ..Absence::default()
    };
    if status == "scheduled" {
        if let Some(start) = local_of(s.get("scheduledStartDateTime"), tz) {
            a.start = start.date().to_string();
        }
        // Fin exclusive (minuit du lendemain) : le dernier jour est la veille.
        if let Some(end) = local_of(s.get("scheduledEndDateTime"), tz) {
            let last = end.checked_sub(1.second()).map_or(end.date(), DateTime::date).to_string();
            if last.as_str() < OPEN_END {
                a.end = last;
            }
        }
    }
    a
}

/// État de l'absence d'Outlook.com tel que l'interface le reçoit.
fn state_of(absence: Absence) -> AbsenceState {
    AbsenceState { available: true, active: absence.enabled, absence, responder: sieve::Responder::Api, ..AbsenceState::default() }
}

/// Absence de la boîte Outlook.com de `user`.
///
/// # Errors
///
/// [`Problem::Unavailable`] : autorisation pas encore donnée ;
/// [`Problem::Failed`] : refus du service, réseau.
pub(crate) fn get(user: &str) -> Result<AbsenceState, Problem> {
    let token = crate::oauth::settings_token(user)?;
    let setting = call("GET", &format!("{API}/me/mailboxSettings/automaticRepliesSetting"), &token, None).map_err(Problem::Failed)?;
    Ok(state_of(from_setting(&setting, &TimeZone::system())))
}

/// Met en route, modifie ou arrête l'absence de la boîte Outlook.com de `user`.
///
/// # Errors
///
/// Comme [`get`] ; réglages invalides ([`Problem::Failed`]).
pub(crate) fn set(user: &str, wanted: Absence) -> Result<AbsenceState, Problem> {
    let wanted = sieve::checked(wanted).map_err(Problem::Failed)?;
    let token = crate::oauth::settings_token(user)?;
    let setting = to_setting(&wanted, &TimeZone::system(), Timestamp::now());
    let body = Json::obj([("automaticRepliesSetting", setting)]);
    call("PATCH", &format!("{API}/me/mailboxSettings"), &token, Some(&body)).map_err(Problem::Failed)?;
    get(user)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paris() -> TimeZone {
        TimeZone::get("Europe/Paris").unwrap()
    }

    fn on(start: &str, end: &str) -> Absence {
        Absence {
            enabled: true,
            message: "Absent.\nÀ bientôt <3".into(),
            start: start.into(),
            end: end.into(),
            days: 7,
            ..Absence::default()
        }
    }

    const NOW: &str = "2026-12-03T10:00:00Z";

    #[test]
    fn ab2_reglage_ecrit() {
        let now: Timestamp = NOW.parse().unwrap();
        let off = to_setting(&Absence { enabled: false, ..on("", "") }, &paris(), now);
        assert_eq!(off.get("status").text(), "disabled");
        assert!(off.get("scheduledStartDateTime").is_null());

        let always = to_setting(&Absence { contacts_only: true, ..on("", "") }, &paris(), now);
        assert_eq!(always.get("status").text(), "alwaysEnabled");
        assert_eq!(always.get("externalAudience").text(), "contactsOnly");
        assert_eq!(always.get("externalReplyMessage").text(), "<html><body><div>Absent.<br>À bientôt &lt;3</div></body></html>");

        // Du 20 au 31 décembre, heure de Paris : du 19 à 23 h UTC au 31 à 23 h UTC.
        let dated = to_setting(&on("2026-12-20", "2026-12-31"), &paris(), now);
        assert_eq!(dated.get("status").text(), "scheduled");
        assert_eq!(dated.get("externalAudience").text(), "all");
        assert_eq!(dated.get("scheduledStartDateTime").get("dateTime").text(), "2026-12-19T23:00:00");
        assert_eq!(dated.get("scheduledStartDateTime").get("timeZone").text(), "UTC");
        assert_eq!(dated.get("scheduledEndDateTime").get("dateTime").text(), "2026-12-31T23:00:00");

        // Fin seule : dès maintenant ; début seul : jusqu'au 31 décembre 2099.
        let until = to_setting(&on("", "2026-12-31"), &paris(), now);
        assert_eq!(until.get("scheduledStartDateTime").get("dateTime").text(), "2026-12-03T10:00:00");
        let from = to_setting(&on("2026-12-20", ""), &paris(), now);
        assert_eq!(from.get("scheduledEndDateTime").get("dateTime").text(), "2099-12-31T23:00:00");
    }

    #[test]
    fn ab2_reglage_relu() {
        let now: Timestamp = NOW.parse().unwrap();
        for (start, end) in [("", ""), ("2026-12-20", "2026-12-31"), ("2026-12-20", ""), ("2026-07-01", "2026-07-15")] {
            let back = from_setting(&to_setting(&on(start, end), &paris(), now), &paris());
            assert!(back.enabled);
            assert_eq!((back.start.as_str(), back.end.as_str()), (start, end), "{start} → {end}");
            assert_eq!(back.message, "Absent.\nÀ bientôt <3");
        }
        assert!(!from_setting(&to_setting(&Absence { enabled: false, ..on("", "") }, &paris(), now), &paris()).enabled);

        // Réglage fait ailleurs, dans un fuseau nommé, fractions de seconde comprises.
        let other = crate::json::parse(
            r#"{"status":"scheduled","externalAudience":"none","internalReplyMessage":"<p>Interne</p>",
                "externalReplyMessage":"","scheduledStartDateTime":{"dateTime":"2026-12-20T00:00:00.0000000","timeZone":"Europe/Paris"},
                "scheduledEndDateTime":{"dateTime":"2027-01-05T00:00:00.0000000","timeZone":"Europe/Paris"}}"#,
        )
        .unwrap();
        let a = from_setting(&other, &paris());
        assert_eq!((a.start.as_str(), a.end.as_str(), a.message.as_str()), ("2026-12-20", "2027-01-04", "Interne"));
        assert!(!a.contacts_only);
        // Fuseau inconnu : heure prise telle quelle.
        let odd = crate::json::parse(
            r#"{"status":"scheduled","scheduledStartDateTime":{"dateTime":"2026-12-20T00:00:00","timeZone":"Fuseau inconnu"},
                "scheduledEndDateTime":{"dateTime":"2026-12-22T00:00:00","timeZone":"Fuseau inconnu"}}"#,
        )
        .unwrap();
        let a = from_setting(&odd, &paris());
        assert_eq!((a.start.as_str(), a.end.as_str()), ("2026-12-20", "2026-12-21"));
    }
}
