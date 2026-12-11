//! Comptes configurés, enregistrés dans `~/.config/fr.librixmail.app/accounts.json`.
//!
//! Le fichier ne contient aucun mot de passe : ils sont dans le trousseau du
//! système (voir `secrets.rs`). Les anciens fichiers qui en contiennent encore
//! sont migrés au démarrage.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

/// Type de connexion chiffrée.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Security {
    /// SSL/TLS si port 993 (IMAP) ou 465 (SMTP), sinon STARTTLS.
    Auto,
    /// TLS dès la connexion (IMAP 993, SMTP 465).
    SslTls,
    /// Connexion en clair puis passage en TLS (IMAP 143, SMTP 587).
    StartTls,
    /// Aucun chiffrement : mot de passe en clair sur le réseau.
    #[serde(rename = "none")]
    Unencrypted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AuthMethod {
    /// « Mot de passe normal » : IMAP LOGIN, SMTP AUTH PLAIN ou LOGIN.
    Normal,
    /// SASL PLAIN explicite (IMAP AUTHENTICATE PLAIN).
    Plain,
    /// `OAuth2` (XOAUTH2) : connexion Outlook.com, sans mot de passe enregistré.
    #[serde(rename = "oauth2")]
    OAuth2,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    pub host: String,
    pub port: u16,
    pub security: Security,
    pub auth: AuthMethod,
    pub username: String,
    /// En mémoire seulement ; jamais écrit dans le fichier.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub password: String,
    /// Empreinte SHA-256 du certificat attendu (`AA:BB:…`), pour Proton Mail Bridge
    /// sur cet ordinateur seulement (lot I3). Vide : vérification habituelle du
    /// certificat et du nom par la bibliothèque TLS du système.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub pinned_cert: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountConfig {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub email: String,
    /// Nom affiché aux destinataires (« De : »). Vide : l'adresse seule.
    #[serde(default)]
    pub display_name: String,
    pub color: String,
    pub imap: ServerConfig,
    pub smtp: ServerConfig,
    #[serde(default = "default_true")]
    pub smtp_same_credentials: bool,
    /// ID d'application Outlook.com (comptes `OAuth2`) ; pas un secret.
    #[serde(default)]
    pub oauth_client_id: String,
    /// Agenda (`CalDAV`), et contacts si `card_url` est vide : adresse du serveur. Vide :
    /// recherche automatique d'après le domaine de l'adresse ; `-` : désactivé.
    #[serde(default)]
    pub dav_url: String,
    /// Serveur des contacts (`CardDAV`) quand il diffère de celui de l'agenda
    /// (Mailo…). Vide : le même que `dav_url` ; `-` : contacts désactivés.
    #[serde(default)]
    pub card_url: String,
    /// Site de l'agenda trouvé par la recherche automatique hors du serveur
    /// IMAP (audit S17), et la réponse de l'utilisateur : `+exemple.fr` (le
    /// mot de passe du compte peut y être envoyé), `-exemple.fr` (refusé).
    /// Vide : pas encore demandé.
    #[serde(default)]
    pub dav_site: String,
    /// Contenu des messages téléchargé d'avance pour la lecture hors connexion
    /// (lot J11b, demande du 18 novembre 2026). Désactivé, pour une très grosse
    /// boîte ou un réseau limité : les en-têtes restent complétés, le contenu
    /// n'est lu qu'à l'ouverture d'un message.
    #[serde(default = "default_true")]
    pub offline_bodies: bool,
}

fn default_true() -> bool {
    true
}

impl AccountConfig {
    /// Contrôles de base avant toute tentative de connexion.
    ///
    /// # Errors
    ///
    /// Le texte à montrer : champ manquant, mot de passe absent, ou une
    /// erreur de [`AccountConfig::validate_shape`].
    pub fn validate(&self) -> Result<(), String> {
        self.validate_shape()?;
        let check = |label: &str, s: &ServerConfig| -> Result<(), String> {
            if s.auth != AuthMethod::OAuth2 && s.password.is_empty() {
                return Err(tr!("{label} : identifiant et mot de passe requis", label = label));
            }
            Ok(())
        };
        check(tr!("Serveur entrant (IMAP)"), &self.imap)?;
        check(tr!("Serveur sortant (SMTP)"), &self.effective_smtp())
    }

    /// Contrôles qui ne dépendent pas des mots de passe : aussi pour un compte
    /// lu dans une sauvegarde, dont les mots de passe sont à part (audit S15,
    /// S16). Serveurs, port, identifiant, certificat épinglé, connexion `OAuth2`
    /// réservée aux serveurs de Google et de Microsoft, en connexion chiffrée,
    /// et adresse d'envoi sans caractère qui sortirait de `MAIL FROM:<…>`.
    ///
    /// # Errors
    ///
    /// Le texte à montrer à l'utilisateur.
    pub fn validate_shape(&self) -> Result<(), String> {
        let check = |label: &str, s: &ServerConfig| -> Result<(), String> {
            if s.host.trim().is_empty() {
                return Err(tr!("{label} : le nom du serveur est vide", label = label));
            }
            if s.port == 0 {
                return Err(tr!("{label} : port invalide", label = label));
            }
            if s.username.trim().is_empty() {
                return Err(tr!("{label} : identifiant requis", label = label));
            }
            if s.auth == AuthMethod::OAuth2 {
                // Le jeton d'une adresse ne part que chez son fournisseur (audit S15).
                if !crate::google::is_google_host(&s.host) && !crate::transport::is_microsoft_host(&s.host) {
                    return Err(tr!(
                        "{label} : la connexion par le fournisseur (OAuth2) n'est possible qu'avec les serveurs de Google ou de Microsoft.",
                        label = label
                    ));
                }
                if s.security == Security::Unencrypted {
                    return Err(tr!(
                        "{label} : choisissez SSL/TLS ou STARTTLS pour une connexion par le fournisseur (OAuth2)",
                        label = label
                    ));
                }
            }
            if !s.pinned_cert.is_empty() {
                // Certificat épinglé : jamais une exception TLS générale (lot I3).
                if !crate::transport::is_loopback(s.host.trim()) {
                    return Err(tr!(
                        "{label} : un certificat épinglé n'est admis que pour Proton Mail Bridge, sur cet ordinateur (127.0.0.1).",
                        label = label
                    ));
                }
                if !crate::transport::is_fingerprint(&s.pinned_cert) {
                    return Err(tr!("{label} : empreinte de certificat invalide", label = label));
                }
                if matches!(s.security, Security::Auto | Security::Unencrypted) {
                    return Err(tr!("{label} : choisissez SSL/TLS ou STARTTLS pour un certificat épinglé", label = label));
                }
            }
            Ok(())
        };
        if self.name.trim().is_empty() || !self.email.contains('@') {
            return Err(tr!("Nom du compte et adresse e-mail requis").into());
        }
        // Adresse d'enveloppe (`MAIL FROM:<…>`) : rien qui en sortirait (audit S14).
        if self.email.trim().chars().any(|c| c.is_whitespace() || c.is_control() || matches!(c, '<' | '>' | '"' | ',' | ';')) {
            return Err(tr!("Adresse e-mail invalide : {email}", email = self.email.trim()));
        }
        check(tr!("Serveur entrant (IMAP)"), &self.imap)?;
        // Avec « mêmes identifiants », ce sont ceux de l'IMAP qui comptent.
        check(tr!("Serveur sortant (SMTP)"), &self.effective_smtp())
    }

    /// Lieux où part le mot de passe IMAP en dehors de la messagerie :
    /// serveurs d'agenda et de contacts saisis, domaine de l'adresse (recherche
    /// automatique) et site accepté par l'utilisateur (audit S17).
    fn pim_destinations(&self) -> [String; 4] {
        let domain = self.email.trim().rsplit('@').next().unwrap_or("").to_ascii_lowercase();
        let accepted = self.dav_site.strip_prefix('+').unwrap_or("").to_ascii_lowercase();
        [self.dav_url.trim().to_ascii_lowercase(), self.card_url.trim().to_ascii_lowercase(), domain, accepted]
    }

    /// Le mot de passe IMAP enregistré pour `previous` peut-il resservir pour
    /// ce compte ? Mêmes serveurs IMAP et SMTP (voir [`same_server`]) **et**
    /// mêmes destinations pour l'agenda et les contacts (audit S17) : sinon,
    /// une fiche modifiée ou une sauvegarde fabriquée l'enverrait ailleurs.
    #[must_use]
    pub fn same_password_destinations(&self, previous: &AccountConfig) -> bool {
        same_server(&previous.imap, &self.imap)
            && same_server(&previous.effective_smtp(), &self.effective_smtp())
            && previous.pim_destinations() == self.pim_destinations()
    }

    /// Identifiants SMTP effectifs (copiés de l'IMAP si demandé).
    pub fn effective_smtp(&self) -> ServerConfig {
        let mut smtp = self.smtp.clone();
        if self.smtp_same_credentials {
            smtp.username.clone_from(&self.imap.username);
            smtp.password.clone_from(&self.imap.password);
            // La connexion Outlook.com vaut pour l'IMAP comme pour le SMTP.
            if self.imap.auth == AuthMethod::OAuth2 {
                smtp.auth = AuthMethod::OAuth2;
            }
        }
        smtp
    }
}

pub(crate) fn load(path: &Path) -> Result<Vec<AccountConfig>, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| tr!("{file} illisible : {e}", file = path.display(), e = e)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(tr!("lecture de {file} impossible : {e}", file = path.display(), e = e)),
    }
}

/// Comptes rangés dans l'ordre de `ids`, choisi dans les réglages (lot RC1).
///
/// # Errors
///
/// Si `ids` ne nomme pas chaque compte exactement une fois : un compte ajouté
/// ou retiré entre-temps, ou une liste fabriquée.
pub(crate) fn reorder(accounts: Vec<AccountConfig>, ids: &[String]) -> Result<Vec<AccountConfig>, String> {
    let invalid = || tr!("Ordre des comptes invalide").to_string();
    if ids.len() != accounts.len() {
        return Err(invalid());
    }
    let mut slots: Vec<Option<AccountConfig>> = accounts.into_iter().map(Some).collect();
    // Un identifiant répété ne retrouve plus son compte, déjà pris : refusé.
    ids.iter()
        .map(|id| slots.iter_mut().find(|slot| slot.as_ref().is_some_and(|c| &c.id == id)).and_then(Option::take).ok_or_else(invalid))
        .collect()
}

pub(crate) fn save(path: &Path, accounts: &[AccountConfig]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| tr!("création de {dir} impossible : {e}", dir = dir.display(), e = e))?;
    }
    // Aucun mot de passe sur le disque : ils sont dans le trousseau.
    let without_passwords: Vec<AccountConfig> = accounts
        .iter()
        .cloned()
        .map(|mut c| {
            c.imap.password.clear();
            c.smtp.password.clear();
            // L'ID d'application Outlook.com est rangé dans le trousseau (oauth.rs).
            c.oauth_client_id.clear();
            c
        })
        .collect();
    let json = serde_json::to_string_pretty(&without_passwords).map_err(|e| e.to_string())?;
    // Écriture atomique : fichier temporaire puis renommage.
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| tr!("écriture de {file} impossible : {e}", file = tmp.display(), e = e))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| tr!("enregistrement de {file} impossible : {e}", file = path.display(), e = e))
}

/// Même serveur et même identifiant : un mot de passe enregistré peut resservir
/// (hôte, port, identifiant et certificat épinglé inchangés). Un autre certificat
/// de Proton Mail Bridge peut être celui d'un autre programme à l'écoute sur le
/// même port (lot I3) : le mot de passe de Bridge est alors redemandé. Passer
/// d'une connexion chiffrée à « aucun chiffrement » le redemande aussi : il
/// partirait en clair (audit S17).
pub(crate) fn same_server(a: &ServerConfig, b: &ServerConfig) -> bool {
    a.host.trim().eq_ignore_ascii_case(b.host.trim())
        && a.port == b.port
        && a.username == b.username
        && a.pinned_cert.trim().eq_ignore_ascii_case(b.pinned_cert.trim())
        && (b.security != Security::Unencrypted || a.security == Security::Unencrypted)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(host: &str) -> ServerConfig {
        ServerConfig {
            host: host.into(),
            port: 993,
            security: Security::SslTls,
            auth: AuthMethod::Normal,
            username: "moi".into(),
            password: "secret".into(),
            pinned_cert: String::new(),
        }
    }

    fn named(id: &str) -> AccountConfig {
        AccountConfig { id: id.into(), ..account() }
    }

    fn ids_of(accounts: &[AccountConfig]) -> Vec<&str> {
        accounts.iter().map(|c| c.id.as_str()).collect()
    }

    #[test]
    fn reorder_suit_l_ordre_choisi() {
        let order: Vec<String> = ["c", "a", "b"].map(String::from).into();
        let got = reorder(vec![named("a"), named("b"), named("c")], &order).expect("ordre complet");
        assert_eq!(ids_of(&got), ["c", "a", "b"]);
    }

    #[test]
    fn reorder_refuse_une_liste_incomplete_ou_repetee() {
        let all = || vec![named("a"), named("b")];
        for ids in [vec!["a"], vec!["a", "a"], vec!["a", "x"], vec!["a", "b", "c"]] {
            let ids: Vec<String> = ids.into_iter().map(String::from).collect();
            assert!(reorder(all(), &ids).is_err(), "liste acceptée à tort : {ids:?}");
        }
    }

    fn account() -> AccountConfig {
        AccountConfig {
            id: "a".into(),
            name: "Moi".into(),
            email: "moi@exemple.fr".into(),
            display_name: String::new(),
            color: String::new(),
            imap: server("imap.exemple.fr"),
            smtp: server("smtp.exemple.fr"),
            smtp_same_credentials: true,
            oauth_client_id: String::new(),
            dav_url: String::new(),
            card_url: String::new(),
            dav_site: String::new(),
            offline_bodies: true,
        }
    }

    #[test]
    fn s15_oauth_reserve_a_google_et_microsoft() {
        let mut c = account();
        c.imap.auth = AuthMethod::OAuth2;
        assert!(c.validate_shape().is_err(), "OAuth2 vers un autre serveur");
        c.imap.host = "outlook.office365.com".into();
        c.smtp.host = "smtp-mail.outlook.com".into();
        assert!(c.validate_shape().is_ok());
        c.imap.security = Security::Unencrypted;
        assert!(c.validate_shape().is_err(), "jeton en clair");
        c.imap.security = Security::SslTls;
        c.imap.host = "imap.gmail.com".into();
        assert!(c.validate_shape().is_ok());
    }

    #[test]
    fn s14_adresse_d_envoi_sans_caractere_de_commande() {
        let mut c = account();
        assert!(c.validate_shape().is_ok());
        for bad in ["moi@exemple.fr> X", "moi@exemple.fr\r\nRCPT", "<moi@exemple.fr>", "a,b@exemple.fr"] {
            c.email = bad.into();
            assert!(c.validate_shape().is_err(), "{bad:?} accepté");
        }
    }

    #[test]
    fn s17_mot_de_passe_garde_seulement_pour_les_memes_destinations() {
        let before = account();
        let mut after = account();
        assert!(after.same_password_destinations(&before));
        after.dav_url = "https://autre.example/dav/".into();
        assert!(!after.same_password_destinations(&before), "adresse de l'agenda changée");
        let mut after = account();
        after.card_url = "https://autre.example/card/".into();
        assert!(!after.same_password_destinations(&before), "adresse des contacts changée");
        let mut after = account();
        after.email = "moi@autre.example".into();
        assert!(!after.same_password_destinations(&before), "domaine de l'adresse changé");
        let mut after = account();
        after.dav_site = "+autre.example".into();
        assert!(!after.same_password_destinations(&before), "site accepté ajouté");
        let mut after = account();
        after.dav_site = "-autre.example".into();
        assert!(after.same_password_destinations(&before), "un refus n'envoie rien");
        let mut after = account();
        after.imap.security = Security::Unencrypted;
        assert!(!after.same_password_destinations(&before), "chiffrement retiré");
        let mut after = account();
        after.imap.security = Security::StartTls;
        assert!(after.same_password_destinations(&before), "autre chiffrement");
    }
}
