//! Sauvegarde complète de la configuration, pour installer Librix Mail sur
//! une autre machine : comptes (mots de passe compris), connexions Outlook.com
//! et Google, réglages de l'interface, agenda et contacts « Sur cet
//! ordinateur ». Le fichier est chiffré par un mot de passe (`crypto.rs`).
//!
//! Le courrier n'y est pas : il se resynchronise depuis les serveurs.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::cache::{Cache, PimItem};
use crate::config::{self, AccountConfig, AuthMethod};
use crate::json::{self, Json};
use crate::router::lock_cache;

pub(crate) const EXTENSION: &str = "lxbackup";

/// Entrée du trousseau sauvegardée telle quelle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Secret {
    pub key: String,
    pub label: String,
    pub value: String,
}

/// Élément « Sur cet ordinateur » (contact ou rendez-vous).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LocalItem {
    pub kind: String,
    pub collection: String,
    pub item: PimItem,
}

/// Contenu d'une sauvegarde. Les comptes restent en JSON (format de `accounts.json`).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Snapshot {
    pub created: i64,
    pub accounts_json: String,
    pub secrets: Vec<Secret>,
    /// Réglages de l'interface (stockage local de la fenêtre) : clé → valeur.
    pub settings: Vec<(String, String)>,
    pub local: Vec<LocalItem>,
    /// Apprentissage du filtre des indésirables (lot SP2) ; `None` : sauvegarde
    /// d'une version précédente, l'apprentissage actuel est gardé.
    pub junk: Option<Vec<crate::cache::SpamTrained>>,
}

/// Signalements gardés au plus dans une sauvegarde importée, et longueur
/// d'un jeton : une sauvegarde modifiée ne gonfle pas le cache.
const JUNK_MAX_ROWS: usize = 100_000;
const JUNK_MAX_TOKEN: usize = 100;

// ================================================================ format

pub(crate) fn to_payload(s: &Snapshot) -> Result<String, String> {
    let accounts = json::parse(&s.accounts_json).map_err(|e| tr!("comptes illisibles : {e}", e = e))?;
    let secrets: Vec<Json> = s
        .secrets
        .iter()
        .map(|x| Json::obj([("key", x.key.clone().into()), ("label", x.label.clone().into()), ("value", x.value.clone().into())]))
        .collect();
    let settings = Json::Obj(s.settings.iter().map(|(k, v)| (k.clone(), Json::Str(v.clone()))).collect());
    let local: Vec<Json> = s
        .local
        .iter()
        .map(|x| {
            Json::obj([
                ("kind", x.kind.clone().into()),
                ("collection", x.collection.clone().into()),
                ("id", x.item.id.clone().into()),
                ("url", x.item.url.clone().into()),
                ("etag", x.item.etag.clone().into()),
                ("raw", x.item.raw.clone().into()),
                ("data", x.item.data.clone().into()),
            ])
        })
        .collect();
    let junk: Vec<Json> = s
        .junk
        .iter()
        .flatten()
        .map(|x| {
            Json::obj([
                ("account", x.account.clone().into()),
                ("key", x.key.clone().into()),
                ("spam", x.spam.into()),
                ("tokens", x.tokens.iter().map(|t| Json::from(t.clone())).collect::<Vec<Json>>().into()),
            ])
        })
        .collect();
    let mut fields: Vec<(&str, Json)> = vec![
        ("app", APP.into()),
        ("created", s.created.into()),
        ("accounts", accounts),
        ("secrets", secrets.into()),
        ("settings", settings),
        ("local", local.into()),
    ];
    if s.junk.is_some() {
        fields.push(("junk", junk.into()));
    }
    Ok(Json::Obj(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect()).to_text())
}

/// Application inscrite dans les sauvegardes.
const APP: &str = "Librix Mail";
/// Application inscrite par les versions précédentes (ancien nom).
const OLD_APP: &str = "Vortex Mail";

pub(crate) fn from_payload(text: &str) -> Result<Snapshot, String> {
    let v = json::parse(text).map_err(|_| tr!("Sauvegarde illisible.").to_string())?;
    if ![APP, OLD_APP].contains(&v.get("app").text()) {
        return Err(tr!("Sauvegarde illisible.").into());
    }
    let accounts = v.get("accounts");
    if !matches!(accounts, Json::Arr(_)) {
        return Err(tr!("Sauvegarde sans comptes.").into());
    }
    let secrets = v
        .get("secrets")
        .items()
        .iter()
        .filter(|x| !x.get("key").text().is_empty())
        .map(|x| Secret {
            key: x.get("key").text().to_string(),
            label: x.get("label").text().to_string(),
            value: x.get("value").text().to_string(),
        })
        .collect();
    let settings = match v.get("settings") {
        Json::Obj(pairs) => pairs.iter().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect(),
        _ => Vec::new(),
    };
    let local = v
        .get("local")
        .items()
        .iter()
        .filter(|x| !x.get("id").text().is_empty())
        .map(|x| LocalItem {
            kind: x.get("kind").text().to_string(),
            collection: x.get("collection").text().to_string(),
            item: PimItem {
                id: x.get("id").text().to_string(),
                url: x.get("url").text().to_string(),
                etag: x.get("etag").text().to_string(),
                raw: x.get("raw").text().to_string(),
                data: x.get("data").text().to_string(),
            },
        })
        .collect();
    // Apprentissage du filtre (lot SP2) : absent des sauvegardes d'avant.
    let junk = match v.get("junk") {
        Json::Arr(items) => Some(
            items
                .iter()
                .take(JUNK_MAX_ROWS)
                .filter(|x| !x.get("account").text().is_empty() && !x.get("key").text().is_empty())
                .map(|x| crate::cache::SpamTrained {
                    account: x.get("account").text().to_string(),
                    key: x.get("key").text().to_string(),
                    spam: x.get("spam").as_bool(),
                    tokens: x
                        .get("tokens")
                        .items()
                        .iter()
                        .map(|t| t.text().to_string())
                        .filter(|t| !t.is_empty() && t.len() <= JUNK_MAX_TOKEN && !t.contains('\n'))
                        .take(crate::spam::MAX_TOKENS_PER_MESSAGE)
                        .collect(),
                })
                .collect(),
        ),
        _ => None,
    };
    let created = v.get("created").as_i64().unwrap_or(0);
    Ok(Snapshot { created, accounts_json: accounts.to_text(), secrets, settings, local, junk })
}

/// Réglages envoyés par l'interface : objet JSON `{ "clé": "valeur" }`.
pub(crate) fn parse_settings(text: &str) -> Vec<(String, String)> {
    match json::parse(text) {
        Ok(Json::Obj(pairs)) => pairs.into_iter().filter_map(|(k, v)| Some((k, v.as_str()?.to_string()))).collect(),
        _ => Vec::new(),
    }
}

pub(crate) fn settings_json(settings: &[(String, String)]) -> String {
    Json::Obj(settings.iter().map(|(k, v)| (k.clone(), Json::Str(v.clone()))).collect()).to_text()
}

// ================================================================ trousseau

/// Identifiant de connexion (adresse) d'un compte.
fn login(c: &AccountConfig) -> String {
    crate::pim::google_user(c).to_string()
}

/// Entrées du trousseau propres à un compte (hors mots de passe IMAP/SMTP,
/// qui voyagent avec la configuration du compte).
fn account_entries(c: &AccountConfig) -> Vec<(String, String)> {
    let user = login(c);
    let mut out = Vec::new();
    if c.imap.auth == AuthMethod::OAuth2 {
        out.extend(crate::oauth::backup_entries(&user));
        out.extend(crate::o365::backup_entries(&user));
    }
    if crate::google::is_google_host(&c.imap.host) {
        out.extend(crate::google::backup_entries(&user));
    }
    out
}

fn read_secret(key: &str, label: &str) -> Result<Option<String>, String> {
    crate::secrets::read(key, label)
}

fn write_secret(s: &Secret) -> Result<(), String> {
    crate::secrets::write(&s.key, &s.label, &s.value)
}

/// Toutes les entrées du trousseau connues (jetons, ID d'application…),
/// sans doublon : celles de la sauvegarde.
fn known_entries(configs: &[AccountConfig]) -> Vec<(String, String)> {
    let mut wanted: Vec<(String, String)> = configs.iter().flat_map(account_entries).collect();
    wanted.push(crate::oauth::backup_global());
    wanted.push(crate::google::backup_global());
    let mut seen = std::collections::HashSet::new();
    wanted.retain(|(key, _)| seen.insert(key.clone()));
    wanted
}

/// Au démarrage : lit une fois chaque entrée connue, ce qui reprend tout de
/// suite celles des versions précédentes (ancien nom de service), même les
/// entrées rarement lues comme l'ID d'application.
pub(crate) fn take_over_old_keyring(configs: &[AccountConfig]) {
    for (key, label) in known_entries(configs) {
        if let Err(e) = read_secret(&key, &label) {
            crate::diag::report(&e);
        }
    }
    // Jeton agenda et contacts rangé sous l'ancienne clé : repris par sa lecture.
    for c in configs.iter().filter(|c| c.imap.auth == AuthMethod::OAuth2) {
        let _ = crate::o365::is_signed_in(&login(c));
    }
}

// ================================================================ export

/// Rassemble tout ce qu'il faut sauvegarder.
pub(crate) fn collect(configs: &[AccountConfig], cache: &Arc<Mutex<Cache>>, settings: Vec<(String, String)>) -> Result<Snapshot, String> {
    let mut secrets = Vec::new();
    for (key, label) in known_entries(configs) {
        if secrets.iter().any(|s: &Secret| s.key == key) {
            continue;
        }
        if let Some(value) = read_secret(&key, &label)? {
            secrets.push(Secret { key, label, value });
        }
    }
    let local = lock_cache(cache)
        .pim_items_of(crate::pim::LOCAL)?
        .into_iter()
        .map(|(kind, collection, item)| LocalItem { kind, collection, item })
        .collect();
    let junk = Some(lock_cache(cache).spam_trained()?);
    let accounts_json = serde_json::to_string(configs).map_err(|e| e.to_string())?;
    Ok(Snapshot { created: now(), accounts_json, secrets, settings, local, junk })
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(i64::MAX))
}

/// Écrit `data` dans un fichier nouveau de `dir` : « Librix Mail - sauvegarde
/// AAAA-MM-JJ.lxbackup », puis « … (2) », etc. Création exclusive : jamais un
/// fichier existant écrasé, jamais un lien symbolique suivi (audit S16).
pub(crate) fn write_new(dir: &Path, stamp: &str, data: &[u8]) -> Result<PathBuf, String> {
    use std::io::Write as _;
    let day = format!("{}-{}-{}", &stamp[0..4], &stamp[4..6], &stamp[6..8]);
    let base = format!("Librix Mail - sauvegarde {day}");
    for n in 1..1000 {
        let path = if n == 1 { dir.join(format!("{base}.{EXTENSION}")) } else { dir.join(format!("{base} ({n}).{EXTENSION}")) };
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                file.write_all(data).map_err(|e| tr!("écriture de {file} impossible : {e}", file = path.display(), e = e))?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(tr!("écriture de {file} impossible : {e}", file = path.display(), e = e)),
        }
    }
    Err(tr!("écriture de {file} impossible : {e}", file = dir.display(), e = tr!("trop de sauvegardes du même jour")))
}

/// Comptes à mot de passe dont le mot de passe n'est pas connu (trousseau
/// verrouillé au démarrage…) : la sauvegarde ne le contiendra pas, l'export le
/// signale (relecture C4).
#[must_use]
pub(crate) fn missing_passwords(configs: &[AccountConfig]) -> Vec<String> {
    configs
        .iter()
        .filter(|c| c.imap.auth != AuthMethod::OAuth2)
        .filter(|c| {
            c.imap.password.is_empty() || (!c.smtp_same_credentials && !c.smtp.username.trim().is_empty() && c.smtp.password.is_empty())
        })
        .map(|c| if c.name.trim().is_empty() { c.email.clone() } else { c.name.clone() })
        .collect()
}

/// Écrit la sauvegarde chiffrée dans `dir` ; renvoie son chemin et les comptes
/// dont le mot de passe manque (voir `missing_passwords`).
pub(crate) fn export(
    configs: &[AccountConfig],
    cache: &Arc<Mutex<Cache>>,
    settings: Vec<(String, String)>,
    password: &str,
    dir: &Path,
) -> Result<(PathBuf, Vec<String>), String> {
    let snapshot = collect(configs, cache, settings)?;
    let file = crate::crypto::seal(password, to_payload(&snapshot)?.as_bytes())?;
    std::fs::create_dir_all(dir).map_err(|e| tr!("dossier {dir} inaccessible : {e}", dir = dir.display(), e = e))?;
    let path = write_new(dir, &crate::pim::utc_stamp(snapshot.created), file.as_bytes())?;
    Ok((path, missing_passwords(configs)))
}

// ================================================================ import

/// Ce que contient une sauvegarde, avant de l'appliquer.
#[derive(Debug, Clone)]
pub(crate) struct Preview {
    pub accounts: Vec<AccountConfig>,
    pub snapshot: Snapshot,
}

/// Déchiffre et lit une sauvegarde (rien n'est encore modifié).
pub(crate) fn read(content: &str, password: &str) -> Result<Preview, String> {
    let plain = crate::crypto::open(password, content)?;
    let text = String::from_utf8(plain).map_err(|_| tr!("Sauvegarde illisible.").to_string())?;
    let snapshot = from_payload(&text)?;
    let accounts: Vec<AccountConfig> = serde_json::from_str(&snapshot.accounts_json).map_err(|e| tr!("comptes illisibles : {e}", e = e))?;
    // Un mot de passe manquant se ressaisit ensuite dans Paramètres. Le reste
    // est contrôlé comme une fiche saisie (audit S15, S16) : serveurs, jeton
    // OAuth réservé à son fournisseur, adresse d'envoi ; identifiants uniques,
    // faits des seuls caractères que l'application leur donne (clés du trousseau).
    let mut ids = BTreeSet::new();
    for c in &accounts {
        let id_ok = !c.id.is_empty() && c.id.len() <= 64 && c.id.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'));
        if !id_ok || !ids.insert(c.id.as_str()) {
            return Err(tr!("Sauvegarde illisible : compte incomplet.").into());
        }
        c.validate_shape().map_err(|e| tr!("Sauvegarde refusée, compte « {name} » : {e}", name = c.name.trim(), e = e))?;
    }
    let snapshot = screen(&accounts, snapshot);
    Ok(Preview { accounts, snapshot })
}

/// Nombre de règles de tri d'une sauvegarde (réglage `librix.rules`), montré
/// avant l'import : une règle peut supprimer du courrier (audit S16).
#[must_use]
pub(crate) fn rule_count(snapshot: &Snapshot) -> usize {
    snapshot
        .settings
        .iter()
        .find(|(key, _)| key == "librix.rules")
        .and_then(|(_, value)| json::parse(value).ok())
        .map_or(0, |v| v.items().len())
}

/// Préfixe des réglages dans les sauvegardes des versions précédentes (ancien nom technique).
const OLD_SETTINGS_PREFIX: &str = "vortex.";

/// Ne garde d'une sauvegarde que ce que l'application y met elle-même : les
/// entrées du trousseau de ses comptes (avec leur libellé habituel) et les
/// réglages `librix.*`. Une sauvegarde fabriquée n'écrit aucune autre entrée.
fn screen(accounts: &[AccountConfig], mut snapshot: Snapshot) -> Snapshot {
    let known = known_entries(accounts);
    snapshot.secrets = snapshot
        .secrets
        .into_iter()
        .filter_map(|s| {
            known.iter().find(|(key, _)| *key == s.key).map(|(key, label)| Secret {
                key: key.clone(),
                label: label.clone(),
                value: s.value,
            })
        })
        .collect();
    // Réglages d'une sauvegarde plus ancienne : repris sous leur nom actuel.
    snapshot.settings = snapshot
        .settings
        .into_iter()
        .map(|(key, value)| match key.strip_prefix(OLD_SETTINGS_PREFIX) {
            Some(rest) => (format!("librix.{rest}"), value),
            None => (key, value),
        })
        .collect();
    snapshot.settings.retain(|(key, _)| key.starts_with("librix."));
    snapshot
}

/// Remplace la configuration actuelle par celle de la sauvegarde. L'application
/// doit ensuite redémarrer (comptes et connexions sont chargés au démarrage).
///
/// Ce qui efface (comptes absents de la sauvegarde) passe en dernier, une fois
/// la nouvelle configuration enregistrée : un import interrompu en cours de
/// route ne laisse pas de compte sans mot de passe ni d'agenda vidé (C2).
pub(crate) fn apply(preview: &Preview, current: &[AccountConfig], config_file: &Path, cache: &Arc<Mutex<Cache>>) -> Result<(), String> {
    // 1. Mots de passe des comptes, puis connexions OAuth et applications. Un
    //    mot de passe absent de la sauvegarde n'efface pas celui déjà enregistré (C4).
    for c in &preview.accounts {
        crate::secrets::store_account_keeping(c, current.iter().find(|o| o.id == c.id))?;
    }
    for s in &preview.snapshot.secrets {
        write_secret(s)?;
    }
    // 2. Agenda et contacts « Sur cet ordinateur », remplacés d'un seul bloc.
    let local: Vec<(String, String, PimItem)> =
        preview.snapshot.local.iter().map(|x| (x.kind.clone(), x.collection.clone(), x.item.clone())).collect();
    lock_cache(cache).pim_replace_account(crate::pim::LOCAL, &local)?;
    // Apprentissage du filtre des indésirables (lot SP2), remplacé d'un bloc ;
    // gardé tel quel pour une sauvegarde d'avant.
    if let Some(junk) = &preview.snapshot.junk {
        lock_cache(cache).spam_replace(junk)?;
    }
    // 3. Fichier des comptes : la nouvelle configuration est complète.
    config::save(config_file, &preview.accounts)?;
    // 4. Comptes actuels absents de la sauvegarde : secrets et cache retirés.
    //    Les jetons OAuth sont rangés par adresse : ceux d'une adresse reprise
    //    par un compte de la sauvegarde (même boîte, autre identifiant), écrits
    //    à l'étape 1, sont gardés (relecture complète n° 19).
    for old in current.iter().filter(|o| !preview.accounts.iter().any(|n| n.id == o.id)) {
        let user = login(old);
        let _ = crate::secrets::delete_account(&old.id);
        if !preview.accounts.iter().any(|n| login(n).eq_ignore_ascii_case(&user)) {
            let _ = crate::oauth::forget(&user);
            let _ = crate::o365::forget(&user);
            let _ = crate::google::forget(&user);
        }
        if let Err(e) = lock_cache(cache).delete_account(&old.id) {
            crate::diag::report(&e);
        }
        let _ = crate::pim::forget_account(cache, &old.id);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imported_backup_writes_only_known_entries() {
        let mut s = sample();
        let (key, label) = crate::oauth::backup_global();
        s.secrets = vec![
            Secret { key: key.clone(), label: "autre libellé".into(), value: "id".into() },
            Secret { key: "ssh/github".into(), label: "x".into(), value: "piège".into() },
        ];
        s.settings.push(("autre.cle".into(), "x".into()));
        s.settings.push((format!("{OLD_SETTINGS_PREFIX}unifiedView"), "true".into()));
        let kept = screen(&[], s);
        assert_eq!(kept.secrets, vec![Secret { key, label, value: "id".into() }]);
        assert_eq!(kept.settings.len(), 3);
        assert!(kept.settings.iter().all(|(k, _)| k.starts_with("librix.")));
        assert!(
            kept.settings.contains(&("librix.unifiedView".to_string(), "true".to_string())),
            "réglage d'une ancienne sauvegarde repris"
        );
    }

    fn sample() -> Snapshot {
        Snapshot {
            created: 1_793_797_000,
            accounts_json: r#"[{"id":"imap1","name":"Gmail 1","imap":{"password":"s3cret"}}]"#.into(),
            secrets: vec![Secret { key: "oauth/client-id".into(), label: "Librix Mail — ID".into(), value: "1234-abcd".into() }],
            settings: vec![("librix.theme".into(), "dark".into()), ("librix.mail".into(), r#"{"syncMinutes":5}"#.into())],
            local: vec![LocalItem {
                kind: "contacts".into(),
                collection: "local:contacts".into(),
                item: PimItem {
                    id: "local|abc".into(),
                    url: String::new(),
                    etag: String::new(),
                    raw: "BEGIN:VCARD\r\nFN:Zoé\r\nEND:VCARD\r\n".into(),
                    data: r#"{"name":"Zoé"}"#.into(),
                },
            }],
            junk: Some(vec![crate::cache::SpamTrained {
                account: "imap1".into(),
                key: "abc@x".into(),
                spam: true,
                tokens: vec!["gagnez".into(), "domain:x.fr".into()],
            }]),
        }
    }

    #[test]
    fn payload_round_trip() {
        let s = sample();
        let text = to_payload(&s).unwrap();
        let back = from_payload(&text).unwrap();
        assert_eq!(back.created, s.created);
        assert_eq!(back.secrets, s.secrets);
        assert_eq!(back.settings, s.settings);
        assert_eq!(back.local, s.local);
        assert_eq!(back.junk, s.junk);
        // Sauvegarde d'avant le lot SP2 : pas d'apprentissage, celui en place est gardé.
        let older = from_payload(&to_payload(&Snapshot { junk: None, ..sample() }).unwrap()).unwrap();
        assert_eq!(older.junk, None);
        // Jetons démesurés ou découpant la liste : écartés.
        let odd = text.replace(r#""gagnez""#, &format!(r#""{}","a\nb""#, "x".repeat(200)));
        assert_eq!(from_payload(&odd).unwrap().junk.unwrap()[0].tokens, ["domain:x.fr"]);
        assert_eq!(json::parse(&back.accounts_json).unwrap(), json::parse(&s.accounts_json).unwrap());
        assert!(from_payload(r#"{"app":"Autre"}"#).is_err());
    }

    #[test]
    fn sauvegardes_des_versions_precedentes_lisibles() {
        let text = to_payload(&sample()).unwrap().replace(&format!(r#""app":"{APP}""#), &format!(r#""app":"{OLD_APP}""#));
        assert!(text.contains(OLD_APP));
        assert_eq!(from_payload(&text).unwrap().settings, sample().settings, "ancienne sauvegarde toujours importée");
    }

    #[test]
    fn sealed_backup_opens_with_the_password() {
        let text = to_payload(&sample()).unwrap();
        let file = crate::crypto::seal_with("mot de passe solide", text.as_bytes(), 1000).unwrap();
        assert!(!file.contains("s3cret"));
        let plain = crate::crypto::open("mot de passe solide", &file).unwrap();
        assert_eq!(from_payload(&String::from_utf8(plain).unwrap()).unwrap().settings, sample().settings);
    }

    #[test]
    fn settings_from_the_interface() {
        let pairs = parse_settings(r#"{"librix.theme":"light","librix.unifiedView":"true","bad":3}"#);
        assert_eq!(pairs, vec![("librix.theme".into(), "light".into()), ("librix.unifiedView".into(), "true".into())]);
        assert_eq!(parse_settings("pas du json"), Vec::new());
        assert_eq!(settings_json(&pairs), r#"{"librix.theme":"light","librix.unifiedView":"true"}"#);
    }

    #[test]
    fn export_reports_missing_passwords() {
        let accounts: Vec<AccountConfig> = serde_json::from_str(
            r#"[{"id":"a","name":"Mailo","email":"a@mailo.com","color":"",
                 "imap":{"host":"h","port":993,"security":"sslTls","auth":"normal","username":"a","password":"s3cret"},
                 "smtp":{"host":"h","port":465,"security":"sslTls","auth":"normal","username":"a"}},
                {"id":"b","name":"Pro","email":"b@x.fr","color":"",
                 "imap":{"host":"h","port":993,"security":"sslTls","auth":"normal","username":"b"},
                 "smtp":{"host":"h","port":465,"security":"sslTls","auth":"normal","username":"b"}}]"#,
        )
        .unwrap();
        assert_eq!(missing_passwords(&accounts), vec!["Pro".to_string()]);
    }

    #[test]
    fn file_names_do_not_overwrite() {
        let dir = std::env::temp_dir().join(format!("lx-backup-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = write_new(&dir, "20261104T130000Z", b"un").unwrap();
        assert_eq!(first.file_name().unwrap(), "Librix Mail - sauvegarde 2026-11-04.lxbackup");
        let second = write_new(&dir, "20261104T130000Z", b"deux").unwrap();
        assert_eq!(second.file_name().unwrap(), "Librix Mail - sauvegarde 2026-11-04 (2).lxbackup");
        assert_eq!(std::fs::read(&first).unwrap(), b"un", "premier fichier intact");
        // Lien symbolique à la place du nom suivant : pas suivi (audit S16).
        #[cfg(unix)]
        {
            let target = dir.join("cible");
            std::os::unix::fs::symlink(&target, dir.join("Librix Mail - sauvegarde 2026-11-04 (3).lxbackup")).unwrap();
            let third = write_new(&dir, "20261104T130000Z", b"trois").unwrap();
            assert_eq!(third.file_name().unwrap(), "Librix Mail - sauvegarde 2026-11-04 (4).lxbackup");
            assert!(!target.exists(), "lien suivi");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
