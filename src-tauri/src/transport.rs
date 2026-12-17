//! Connexions réseau : TCP, SSL/TLS, STARTTLS, authentification IMAP et SMTP.

use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use imap_lite::Client;

use crate::config::{AuthMethod, Security, ServerConfig};

/// Flux réseau quelconque (clair ou chiffré).
pub(crate) trait Stream: Read + Write + Send {}
impl<T: Read + Write + Send> Stream for T {}

pub(crate) type Session = Client<Box<dyn Stream>>;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const IO_TIMEOUT: Duration = Duration::from_secs(60);
/// Attente d'une réponse SMTP : la RFC 5321 (§4.5.3.2) demande de patienter
/// jusqu'à 10 minutes après la fin du message, le temps que le serveur
/// l'analyse ; abandonner avant ferait croire à un échec un envoi accepté
/// (relecture complète n° 9).
const SMTP_REPLY_TIMEOUT: Duration = Duration::from_mins(10);
/// Délai de lecture d'une session IMAP ouverte (lot N2) : chaque délai écoulé
/// est attendu de nouveau jusqu'à `IO_TIMEOUT` (patience d'`imap-lite`), et
/// l'échéance d'une commande est vérifiée à chaque fois. Une recherche bornée
/// s'arrête donc au plus 5 s après son échéance, au lieu de 60 s.
const IMAP_TICK: Duration = Duration::from_secs(5);

/// Connexion TCP à `host`, chaque adresse essayée à son tour, avec un délai
/// de connexion et de lecture (IMAP, SMTP, serveur de jetons).
pub(crate) fn tcp(host: &str, port: u16) -> Result<TcpStream, String> {
    tcp_within(host, port, CONNECT_TIMEOUT)
}

/// Comme [`tcp`], avec un délai de connexion `connect` par adresse : plus
/// court pour un service facultatif (lot RC3 : le service d'absence, port
/// 4190, qu'un serveur peut ignorer sans répondre).
pub(crate) fn tcp_within(host: &str, port: u16, connect: Duration) -> Result<TcpStream, String> {
    let addrs = (host, port).to_socket_addrs().map_err(|e| tr!("serveur « {host} » introuvable : {e}", host = host, e = e))?;
    let mut last_error = None;
    for addr in addrs {
        match TcpStream::connect_timeout(&addr, connect) {
            Ok(stream) => {
                stream.set_read_timeout(Some(IO_TIMEOUT)).ok();
                stream.set_write_timeout(Some(IO_TIMEOUT)).ok();
                return Ok(stream);
            }
            Err(e) => last_error = Some(e),
        }
    }
    Err(match last_error {
        Some(e) => tr!("connexion à {host}:{port} impossible : {e}", host = host, port = port, e = e),
        None => tr!("aucune adresse pour {host}", host = host),
    })
}

/// Connecteur TLS de toute l'application (IMAP, SMTP, HTTP, jetons) : TLS 1.2
/// au moins, comme le demandent les RFC 8996 et 8314 (relecture complète
/// n° 34). La vérification du certificat et du nom d'hôte reste celle par
/// défaut de la bibliothèque du système.
///
/// # Errors
///
/// Bibliothèque TLS du système indisponible.
pub(crate) fn tls_connector() -> Result<native_tls::TlsConnector, String> {
    native_tls::TlsConnector::builder()
        .min_protocol_version(Some(native_tls::Protocol::Tlsv12))
        .build()
        .map_err(|e| tr!("TLS indisponible : {e}", e = e))
}

/// Connexion SMTP : comme `tcp`, avec l'attente de réponse de la RFC 5321.
fn smtp_tcp(host: &str, port: u16) -> Result<TcpStream, String> {
    let stream = tcp(host, port)?;
    stream.set_read_timeout(Some(SMTP_REPLY_TIMEOUT)).ok();
    Ok(stream)
}

/// Chiffrement d'une connexion. `pin` vide : certificat et nom vérifiés par la
/// bibliothèque du système. Sinon (Proton Mail Bridge, lot I3), voir [`tls_pinned`].
fn tls<S: Read + Write + std::fmt::Debug + 'static>(host: &str, pin: &str, stream: S) -> Result<native_tls::TlsStream<S>, String> {
    if !pin.is_empty() {
        return tls_pinned(host, pin, stream);
    }
    let connector = tls_connector()?;
    connector.connect(host, stream).map_err(|e| handshake_failed(host, &e))
}

/// Chiffrement d'une connexion ouverte en clair puis passée par `STARTTLS`,
/// hors IMAP et SMTP (lot AB, `ManageSieve`) : certificat et nom vérifiés par
/// la bibliothèque du système, sans certificat épinglé.
///
/// # Errors
///
/// Négociation refusée, certificat ou nom invalides.
pub(crate) fn tls_stream<S: Read + Write + std::fmt::Debug + 'static>(host: &str, stream: S) -> Result<native_tls::TlsStream<S>, String> {
    tls(host, "", stream)
}

fn handshake_failed<S: std::fmt::Debug + 'static>(host: &str, e: &native_tls::HandshakeError<S>) -> String {
    tr!("négociation SSL/TLS avec {host} échouée : {e}", host = host, e = e)
}

// ---------------------------------------------------------------- Proton Mail Bridge (lot I3)

/// Hôte de Proton Mail Bridge : la boucle locale de cet ordinateur.
const BRIDGE_HOST: &str = "127.0.0.1";

/// Adresse IP de la boucle locale (`127.0.0.1`, `::1`…) : seul cas où un certificat
/// épinglé remplace la vérification habituelle. Un nom (`localhost`) n'est pas
/// admis : il passe par le résolveur du système.
pub(crate) fn is_loopback(host: &str) -> bool {
    host.parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback())
}

/// Empreinte SHA-256 d'un certificat (DER), en majuscules par paires séparées de
/// « : », comme l'affichent les navigateurs et `openssl x509 -fingerprint -sha256`.
pub(crate) fn fingerprint(der: &[u8]) -> String {
    let hex: Vec<String> = crate::crypto::sha256(der).iter().map(|b| format!("{b:02X}")).collect();
    hex.join(":")
}

/// Empreinte bien formée : 32 paires hexadécimales séparées de « : ».
pub(crate) fn is_fingerprint(s: &str) -> bool {
    let pairs: Vec<&str> = s.trim().split(':').collect();
    pairs.len() == 32 && pairs.iter().all(|p| p.len() == 2 && p.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Connecteur sans vérification du certificat ni du nom, réservé à [`tls_pinned`]
/// et à [`bridge_fingerprint`] : l'empreinte du certificat est contrôlée juste
/// après la négociation, avant tout identifiant. La négociation prouve que le
/// serveur détient la clé privée du certificat présenté.
fn unverified_connector() -> Result<native_tls::TlsConnector, String> {
    native_tls::TlsConnector::builder()
        .min_protocol_version(Some(native_tls::Protocol::Tlsv12))
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
        .map_err(|e| tr!("TLS indisponible : {e}", e = e))
}

/// Empreinte du certificat présenté par le serveur d'une connexion chiffrée.
fn presented<S: Read + Write>(stream: &native_tls::TlsStream<S>) -> Result<String, String> {
    match stream.peer_certificate() {
        Ok(Some(cert)) => cert.to_der().map(|der| fingerprint(&der)).map_err(|e| e.to_string()),
        Ok(None) => Err(tr!("Proton Mail Bridge n'a présenté aucun certificat.").into()),
        Err(e) => Err(e.to_string()),
    }
}

/// Chiffrement avec un certificat épinglé : Proton Mail Bridge présente un
/// certificat auto-signé, que la bibliothèque du système refuserait. Admis sur la
/// boucle locale seulement ; la connexion est refusée si l'empreinte du certificat
/// diffère de `pin`, confirmée par l'utilisateur à l'ajout du compte.
fn tls_pinned<S: Read + Write + std::fmt::Debug + 'static>(host: &str, pin: &str, stream: S) -> Result<native_tls::TlsStream<S>, String> {
    if !is_loopback(host) {
        return Err(tr!(
            "Certificat épinglé refusé pour {host} : il n'est admis que pour Proton Mail Bridge, sur cet ordinateur (127.0.0.1).",
            host = host
        ));
    }
    let stream = unverified_connector()?.connect(host, stream).map_err(|e| handshake_failed(host, &e))?;
    let found = presented(&stream)?;
    if !found.eq_ignore_ascii_case(pin.trim()) {
        return Err(tr!(
            "Le certificat de Proton Mail Bridge a changé (empreinte {found}, {pin} attendue). Si vous avez réinstallé ou réinitialisé Bridge, \
             modifiez le compte et acceptez le nouveau certificat ; sinon, ne vous connectez pas.",
            found = found,
            pin = pin.trim()
        ));
    }
    Ok(stream)
}

/// Empreinte du certificat de Proton Mail Bridge, lue sur son serveur IMAP
/// (`127.0.0.1:port`) pour être montrée à l'utilisateur avant d'être épinglée.
/// Aucun identifiant n'est envoyé.
///
/// # Errors
///
/// Bridge absent ou arrêté, chiffrement demandé non proposé, négociation échouée.
pub(crate) fn bridge_fingerprint(port: u16, security: Security) -> Result<String, String> {
    let absent = || {
        tr!("Proton Mail Bridge ne répond pas sur cet ordinateur (port {port}). Lancez Bridge et connectez-y votre compte Proton, puis réessayez.", port = port)
    };
    let tcp = probe_tcp(BRIDGE_HOST, port).ok_or_else(absent)?;
    let connector = unverified_connector()?;
    match security {
        Security::SslTls => presented(&connector.connect(BRIDGE_HOST, tcp).map_err(|e| handshake_failed(BRIDGE_HOST, &e))?),
        Security::StartTls => {
            let mut plain = Client::connect(tcp).map_err(imap_err)?;
            if plain.capabilities().is_empty() {
                plain.refresh_capabilities().map_err(imap_err)?;
            }
            if !plain.has_capability("STARTTLS") {
                return Err(tr!("{host}:{port} ne propose pas STARTTLS. Essayez SSL/TLS (port 993).", host = BRIDGE_HOST, port = port));
            }
            let raw = plain.starttls().map_err(imap_err)?;
            presented(&connector.connect(BRIDGE_HOST, raw).map_err(|e| handshake_failed(BRIDGE_HOST, &e))?)
        }
        Security::Auto | Security::Unencrypted => Err(tr!("choisissez SSL/TLS ou STARTTLS pour un certificat épinglé").into()),
    }
}

/// Chiffrement réellement utilisé quand l'utilisateur a choisi « Auto ».
fn resolve(security: Security, port: u16, implicit_tls_port: u16) -> Security {
    match security {
        Security::Auto if port == implicit_tls_port => Security::SslTls,
        Security::Auto => Security::StartTls,
        other => other,
    }
}

pub(crate) fn security_label(s: Security) -> &'static str {
    match s {
        Security::Auto => "Auto",
        Security::SslTls => "SSL/TLS",
        Security::StartTls => "STARTTLS",
        Security::Unencrypted => tr!("aucun chiffrement"),
    }
}

#[expect(clippy::needless_pass_by_value, reason = "utilisée avec map_err, qui passe l'erreur par valeur")]
fn imap_err(e: imap_lite::Error) -> String {
    e.to_string()
}

/// Mot de passe, ou jeton d'accès pour un compte `OAuth2` (Gmail ou Outlook.com).
/// Le jeton d'une adresse ne part que vers les serveurs de son fournisseur, et
/// jamais sans chiffrement (audit S15) : un compte importé ou modifié qui vise
/// un autre serveur ne le reçoit pas.
fn secret(cfg: &ServerConfig) -> Result<String, String> {
    if cfg.auth == AuthMethod::OAuth2 {
        return oauth_secret(cfg);
    }
    if cfg.password.is_empty() {
        return Err(tr!("Mot de passe absent du trousseau du système. \
            Ouvrez Paramètres, modifiez le compte et saisissez-le à nouveau.")
        .into());
    }
    Ok(cfg.password.clone())
}

/// Mot de passe IMAP d'un compte, pour le service d'absence du même serveur
/// (lot AB) ; jamais un jeton `OAuth2`.
///
/// # Errors
///
/// Compte `OAuth2`, ou mot de passe absent du trousseau.
pub(crate) fn password(cfg: &ServerConfig) -> Result<String, String> {
    if cfg.auth == AuthMethod::OAuth2 {
        return Err(tr!("Ce compte ne propose pas de réponse d'absence par Sieve.").into());
    }
    secret(cfg)
}

thread_local! {
    /// Le dernier `open_imap` de ce fil a-t-il vu l'identification refusée par
    /// le serveur (`NO` à `LOGIN` ou `AUTHENTICATE`) ? Voir [`login_refused`].
    static LOGIN_REFUSED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Le dernier [`open_imap`] de ce fil a-t-il échoué parce que le serveur a
/// refusé l'identification (mot de passe changé, connexion révoquée) ? Une
/// nouvelle tentative ne ferait qu'ajouter un refus (audit B15).
pub(crate) fn login_refused() -> bool {
    LOGIN_REFUSED.get()
}

/// Ouvre une session IMAP authentifiée. Renvoie aussi le chiffrement utilisé.
pub(crate) fn open_imap(cfg: &ServerConfig) -> Result<(Session, Security), String> {
    LOGIN_REFUSED.set(false);
    let secret = secret(cfg)?;
    let host = cfg.host.trim();
    let security = resolve(cfg.security, cfg.port, 993);
    let raw = tcp(host, cfg.port)?;
    // Même socket, pour régler son délai de lecture une fois la session
    // ouverte, sous le chiffrement (lot N2).
    let socket = raw.try_clone().ok();
    let mut session: Session = match security {
        Security::SslTls => {
            let stream: Box<dyn Stream> = Box::new(tls(host, &cfg.pinned_cert, raw)?);
            Client::connect(stream).map_err(imap_err)?
        }
        Security::StartTls => {
            let mut plain = Client::connect(raw).map_err(imap_err)?;
            if plain.capabilities().is_empty() {
                plain.refresh_capabilities().map_err(imap_err)?;
            }
            if !plain.has_capability("STARTTLS") {
                return Err(tr!("{host}:{port} ne propose pas STARTTLS. Essayez SSL/TLS (port 993).", host = host, port = cfg.port));
            }
            let raw = plain.starttls().map_err(imap_err)?;
            let stream: Box<dyn Stream> = Box::new(tls(host, &cfg.pinned_cert, raw)?);
            let mut client = Client::resume(stream);
            client.refresh_capabilities().map_err(imap_err)?;
            client
        }
        Security::Unencrypted | Security::Auto => {
            let stream: Box<dyn Stream> = Box::new(raw);
            Client::connect(stream).map_err(imap_err)?
        }
    };

    if session.capabilities().is_empty() {
        session.refresh_capabilities().map_err(imap_err)?;
    }
    let user = cfg.username.trim();
    let result = match cfg.auth {
        // LOGINDISABLED : le serveur juge la connexion non sûre pour un mot de
        // passe ; AUTHENTICATE PLAIN l'enverrait tout autant en clair.
        AuthMethod::Normal | AuthMethod::Plain if session.has_capability("LOGINDISABLED") => {
            return Err(tr!("Le serveur refuse le mot de passe sur une connexion non chiffrée. \
                        Choisissez SSL/TLS ou STARTTLS.")
            .into());
        }
        AuthMethod::Normal => session.login(user, &secret),
        AuthMethod::Plain => session.authenticate_plain(user, &secret),
        AuthMethod::OAuth2 => session.authenticate_xoauth2(user, &secret),
    };
    LOGIN_REFUSED.set(matches!(result, Err(imap_lite::Error::No(_))));
    // Jeton refusé (révoqué entre-temps) : oublié et renouvellement tenté, ce qui
    // propose « Reconnecter » si l'autorisation elle-même a été retirée.
    if matches!(result, Err(imap_lite::Error::No(_))) && cfg.auth == AuthMethod::OAuth2 {
        oauth_refused(cfg, user);
    }
    result.map_err(|e| match e {
        imap_lite::Error::No(t) if cfg.auth == AuthMethod::OAuth2 && crate::google::is_google_host(&cfg.host) => tr!(
            "Connexion Google refusée par le serveur IMAP ({t}). Causes probables : l'accès au \
             courrier n'a pas été autorisé (cliquez sur « Se reconnecter » et cochez « Gmail » sur \
             la page Google), ou l'API Gmail n'est pas ajoutée à votre application Google.",
            t = t
        ),
        imap_lite::Error::No(t) if cfg.auth == AuthMethod::OAuth2 => tr!(
            "Connexion Outlook.com refusée par le serveur IMAP ({t}). Causes probables : \
             la connexion a été faite avec un autre compte dans le navigateur \
             (cliquez sur « Se reconnecter » et choisissez le bon compte), ou l'accès IMAP \
             n'est pas activé dans Outlook.com (Paramètres → Courrier → Transfert et IMAP).",
            t = t
        ),
        imap_lite::Error::No(t) => tr!("Identifiant ou mot de passe refusé ({t})", t = t),
        other => other.to_string(),
    })?;
    // Connexion et authentification faites avec le délai de 60 s ; ensuite,
    // délai court et patience de 60 s (lot N2).
    if socket.is_some_and(|s| s.set_read_timeout(Some(IMAP_TICK)).is_ok()) {
        session.set_patience(Some(IO_TIMEOUT));
    }
    Ok((session, security))
}

// ---------------------------------------------------------------- SMTP

/// Échec d'un échange SMTP : le texte affiché, et ce qui l'a causé (lot BE2).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SmtpError {
    cause: SmtpCause,
    message: String,
}

/// Cause d'un [`SmtpError`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SmtpCause {
    /// Réseau, chiffrement, réponse illisible : rien ne dit que ça durera.
    Io,
    /// Le serveur a répondu par ce code.
    Reply(u16),
    /// Le serveur ne propose pas ce qu'il faut (STARTTLS, méthode
    /// d'authentification, SMTPUTF8) : un nouvel essai échouerait de même.
    Unsupported,
}

impl SmtpError {
    fn reply(code: u16, message: String) -> Self {
        Self { cause: SmtpCause::Reply(code), message }
    }

    fn unsupported(message: String) -> Self {
        Self { cause: SmtpCause::Unsupported, message }
    }

    /// Même cause, autre texte (contexte ajouté).
    fn context(self, message: String) -> Self {
        Self { cause: self.cause, message }
    }

    /// Ce qu'un échec survenu avant l'envoi du contenu dit du message : rien
    /// n'est parti, et seul un refus temporaire (4xx) ou une panne vaut un
    /// nouvel essai.
    fn before_data(self) -> SmtpFailure {
        let fate = match self.cause {
            SmtpCause::Io | SmtpCause::Reply(400..=499) => SendFate::Retry,
            SmtpCause::Reply(_) | SmtpCause::Unsupported => SendFate::Refused,
        };
        SmtpFailure { fate, message: self.message }
    }
}

impl std::fmt::Display for SmtpError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for SmtpError {}

impl From<String> for SmtpError {
    fn from(message: String) -> Self {
        Self { cause: SmtpCause::Io, message }
    }
}

impl From<SmtpError> for String {
    fn from(e: SmtpError) -> Self {
        e.message
    }
}

/// Ce qu'un échec d'envoi dit du message (lot BE2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SendFate {
    /// Rien n'est parti, et un nouvel essai peut réussir (réseau coupé,
    /// serveur indisponible, refus temporaire 4xx).
    Retry,
    /// Rien n'est parti, et un nouvel essai échouerait de même (refus 5xx,
    /// authentification refusée, serveur qui ne propose pas ce qu'il faut).
    Refused,
    /// Le contenu est parti sans que le serveur confirme l'avoir reçu : le
    /// message est peut-être en route.
    Uncertain,
}

/// Échec d'un envoi SMTP, avec ce qu'il dit du message (lot BE2).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SmtpFailure {
    pub(crate) fate: SendFate,
    message: String,
}

impl SmtpFailure {
    /// Texte de l'échec, tel qu'affiché.
    pub(crate) fn message(&self) -> &str {
        &self.message
    }
}

impl std::fmt::Display for SmtpFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for SmtpFailure {}

/// Plafonds d'une réponse SMTP : une ligne fait au plus 512 octets selon la
/// RFC 5321 (marge large ici), et `EHLO` en annonce une vingtaine.
const SMTP_MAX_LINE: usize = 4096;
const SMTP_MAX_LINES: usize = 200;

pub(crate) fn smtp_reply(s: &mut dyn Stream) -> Result<(u16, Vec<String>), String> {
    let mut lines = Vec::new();
    loop {
        let mut line = Vec::new();
        let mut byte = [0u8; 1];
        loop {
            let n = s.read(&mut byte).map_err(|e| tr!("SMTP : {e}", e = e))?;
            if n == 0 {
                return Err(tr!("SMTP : connexion fermée par le serveur").into());
            }
            if byte[0] == b'\n' {
                break;
            }
            line.push(byte[0]);
            if line.len() > SMTP_MAX_LINE {
                return Err(tr!("SMTP : réponse trop longue").into());
            }
        }
        let text = String::from_utf8_lossy(&line).trim_end_matches('\r').to_string();
        let code: u16 =
            text.get(..3).and_then(|c| c.parse().ok()).ok_or_else(|| tr!("SMTP : réponse illisible « {text} »", text = text))?;
        let last = text.as_bytes().get(3) != Some(&b'-');
        lines.push(text.get(4..).unwrap_or("").to_string());
        if last {
            return Ok((code, lines));
        }
        if lines.len() >= SMTP_MAX_LINES {
            return Err(tr!("SMTP : réponse trop longue").into());
        }
    }
}

fn smtp_cmd(s: &mut dyn Stream, cmd: &str, expect: u16) -> Result<Vec<String>, SmtpError> {
    smtp_cmd_codes(s, cmd, &[expect])
}

fn smtp_cmd_codes(s: &mut dyn Stream, cmd: &str, accepted: &[u16]) -> Result<Vec<String>, SmtpError> {
    let expect = accepted[0];
    s.write_all(format!("{cmd}\r\n").as_bytes()).map_err(|e| tr!("SMTP : {e}", e = e))?;
    s.flush().map_err(|e| tr!("SMTP : {e}", e = e))?;
    let (code, lines) = smtp_reply(s)?;
    if !accepted.contains(&code) {
        // Ne jamais afficher les identifiants envoyés.
        let reply = lines.join(" ");
        return Err(SmtpError::reply(
            code,
            if cmd.starts_with("AUTH") || expect == 334 || expect == 235 {
                tr!("SMTP authentification : {code} {reply}", code = code, reply = reply)
            } else {
                tr!("SMTP {cmd} : {code} {reply}", cmd = cmd, code = code, reply = reply)
            },
        ));
    }
    Ok(lines)
}

fn smtp_expect_greeting(s: &mut dyn Stream) -> Result<(), SmtpError> {
    let (code, lines) = smtp_reply(s)?;
    if code != 220 {
        return Err(SmtpError::reply(code, tr!("SMTP : accueil inattendu {code} {reply}", code = code, reply = lines.join(" "))));
    }
    Ok(())
}

fn smtp_auth(s: &mut dyn Stream, ehlo: &[String], user: &str, password: &str, method: AuthMethod) -> Result<(), SmtpError> {
    if method == AuthMethod::OAuth2 {
        let token = imap_lite::base64_encode(format!("user={user}\x01auth=Bearer {password}\x01\x01").as_bytes());
        s.write_all(format!("AUTH XOAUTH2 {token}\r\n").as_bytes()).map_err(|e| tr!("SMTP : {e}", e = e))?;
        s.flush().map_err(|e| tr!("SMTP : {e}", e = e))?;
        let (code, lines) = smtp_reply(s)?;
        return match code {
            235 => Ok(()),
            // Détail de l'erreur en base64 : on l'acquitte, le serveur conclut par 535.
            334 => {
                s.write_all(b"\r\n").map_err(|e| tr!("SMTP : {e}", e = e))?;
                let (code, lines) = smtp_reply(s)?;
                Err(SmtpError::reply(code, tr!("SMTP : connexion OAuth2 refusée ({code} {reply})", code = code, reply = lines.join(" "))))
            }
            _ => Err(SmtpError::reply(code, tr!("SMTP : connexion OAuth2 refusée ({code} {reply})", code = code, reply = lines.join(" ")))),
        };
    }
    let auth_line = ehlo.iter().find(|l| l.to_ascii_uppercase().starts_with("AUTH")).map_or_default(|l| l.to_ascii_uppercase());
    if auth_line.contains("PLAIN") {
        let token = imap_lite::base64_encode(format!("\0{user}\0{password}").as_bytes());
        smtp_cmd(s, &format!("AUTH PLAIN {token}"), 235)?;
    } else if auth_line.contains("LOGIN") {
        smtp_cmd(s, "AUTH LOGIN", 334)?;
        smtp_cmd(s, &imap_lite::base64_encode(user.as_bytes()), 334)?;
        smtp_cmd(s, &imap_lite::base64_encode(password.as_bytes()), 235)?;
    } else {
        return Err(SmtpError::unsupported(tr!("Le serveur SMTP ne propose ni AUTH PLAIN ni AUTH LOGIN").into()));
    }
    Ok(())
}

/// Vérifie le serveur sortant : connexion, chiffrement et authentification.
pub(crate) fn check_smtp(cfg: &ServerConfig) -> Result<Security, String> {
    let mut c = smtp_open(cfg).map_err(String::from)?;
    let _ = smtp_cmd(c.stream.as_mut(), "QUIT", 221);
    Ok(c.security)
}

/// Le service a-t-il coupé l'envoi SMTP de cette boîte (Outlook.com, comptes
/// récents : « 535 5.7.139 … `SmtpClientAuthentication` is disabled ») ? Les
/// messages partent alors par l'API d'Outlook.com.
#[must_use]
pub(crate) fn smtp_disabled_by_service(cfg: &ServerConfig, error: &str) -> bool {
    cfg.auth == AuthMethod::OAuth2 && !crate::google::is_google_host(&cfg.host) && error.contains("5.7.139")
}

/// Jeton `OAuth2` du compte, seulement pour un serveur de Google ou de
/// Microsoft et en connexion chiffrée (audit S15).
fn oauth_secret(cfg: &ServerConfig) -> Result<String, String> {
    if cfg.security == Security::Unencrypted {
        return Err(tr!("Connexion par le fournisseur (OAuth2) refusée sans chiffrement : choisissez SSL/TLS ou STARTTLS.").into());
    }
    if crate::google::is_google_host(&cfg.host) {
        crate::google::access_token(cfg.username.trim())
    } else if is_microsoft_host(&cfg.host) {
        crate::oauth::access_token(cfg.username.trim())
    } else {
        Err(tr!(
            "Connexion par le fournisseur (OAuth2) refusée pour {host} : elle n'est possible qu'avec les serveurs de Google ou de Microsoft.",
            host = cfg.host.trim()
        ))
    }
}

/// Serveur d'Outlook.com ou d'O365 : il range lui-même le message envoyé
/// dans « Éléments envoyés ».
#[must_use]
pub(crate) fn is_microsoft_host(host: &str) -> bool {
    let host = host.trim().trim_end_matches('.').to_ascii_lowercase();
    ["outlook.com", "office365.com"].iter().any(|d| host == *d || host.ends_with(&format!(".{d}")))
}

/// Nom annoncé par `EHLO` : l'adresse locale de la connexion, en littéral
/// (`[192.0.2.1]`, `[IPv6:2001:db8::1]`). `librixmail` n'était ni un nom de
/// domaine complet ni un littéral, et certains serveurs le refusent (RFC 5321
/// §4.1.1.1 ; relecture complète n° 8). Une adresse du réseau local (`192.168…`,
/// `10…`, `fd…`) n'est pas annoncée : le serveur la recopierait dans l'en-tête
/// `Received`, lu par le destinataire (audit S14) ; `[127.0.0.1]` à la place.
fn hello_name(stream: &TcpStream) -> String {
    stream.local_addr().map_or_else(|_| LOCAL_HELLO.to_string(), |a| hello_literal(a.ip()))
}

const LOCAL_HELLO: &str = "[127.0.0.1]";

fn hello_literal(ip: std::net::IpAddr) -> String {
    match ip {
        std::net::IpAddr::V4(ip) if ip.is_private() || ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() => {
            LOCAL_HELLO.to_string()
        }
        std::net::IpAddr::V4(ip) => format!("[{ip}]"),
        std::net::IpAddr::V6(ip) => match ip.to_ipv4_mapped() {
            Some(v4) => hello_literal(std::net::IpAddr::V4(v4)),
            // Adresses locales (fc00::/7) et de lien (fe80::/10).
            None if ip.is_loopback()
                || ip.is_unspecified()
                || (ip.segments()[0] & 0xfe00) == 0xfc00
                || (ip.segments()[0] & 0xffc0) == 0xfe80 =>
            {
                LOCAL_HELLO.to_string()
            }
            None => format!("[IPv6:{ip}]"),
        },
    }
}

/// `EHLO`, puis `HELO` si le serveur ne connaît pas `EHLO` (RFC 5321 §3.2) ;
/// renvoie les extensions annoncées (aucune après `HELO`).
fn smtp_hello(s: &mut dyn Stream, name: &str) -> Result<Vec<String>, SmtpError> {
    s.write_all(format!("EHLO {name}\r\n").as_bytes()).map_err(|e| tr!("SMTP : {e}", e = e))?;
    s.flush().map_err(|e| tr!("SMTP : {e}", e = e))?;
    let (code, lines) = smtp_reply(s)?;
    match code {
        250 => Ok(lines),
        500 | 502 => {
            smtp_cmd(s, &format!("HELO {name}"), 250)?;
            Ok(Vec::new())
        }
        _ => Err(SmtpError::reply(code, tr!("SMTP EHLO : {code} {reply}", code = code, reply = lines.join(" ")))),
    }
}

// ---------------------------------------------------------------- essais sans mot de passe

/// Attente d'un serveur essayé pendant la recherche des réglages d'un compte (lot I1).
const PROBE_TIMEOUT: Duration = Duration::from_secs(5);

/// Connexion TCP courte, pour un essai : chaque adresse du nom à son tour (une
/// adresse IPv6 injoignable ne cache pas l'IPv4), trois au plus.
fn probe_tcp(host: &str, port: u16) -> Option<TcpStream> {
    let stream = (host, port).to_socket_addrs().ok()?.take(3).find_map(|addr| TcpStream::connect_timeout(&addr, PROBE_TIMEOUT).ok())?;
    stream.set_read_timeout(Some(PROBE_TIMEOUT)).ok()?;
    stream.set_write_timeout(Some(PROBE_TIMEOUT)).ok()?;
    Some(stream)
}

/// Le serveur IMAP `host:port` répond avec le chiffrement `security`, certificat
/// valable pour ce nom ; aucun identifiant n'est envoyé (lot I1).
pub(crate) fn probe_imap(host: &str, port: u16, security: Security) -> bool {
    let Some(tcp) = probe_tcp(host, port) else { return false };
    match security {
        Security::SslTls => tls(host, "", tcp).is_ok_and(|stream| Client::connect(stream).is_ok()),
        Security::StartTls => {
            let Ok(mut plain) = Client::connect(tcp) else { return false };
            if plain.capabilities().is_empty() && plain.refresh_capabilities().is_err() {
                return false;
            }
            plain.has_capability("STARTTLS") && plain.starttls().is_ok_and(|raw| tls(host, "", raw).is_ok())
        }
        Security::Auto | Security::Unencrypted => false,
    }
}

/// Le serveur SMTP `host:port` accueille avec le chiffrement `security`, certificat
/// valable pour ce nom ; aucun identifiant n'est envoyé (lot I1).
pub(crate) fn probe_smtp(host: &str, port: u16, security: Security) -> bool {
    let Some(tcp) = probe_tcp(host, port) else { return false };
    let name = hello_name(&tcp);
    match security {
        Security::SslTls => tls(host, "", tcp).is_ok_and(|mut stream| smtp_expect_greeting(&mut stream).is_ok()),
        Security::StartTls => {
            let mut plain = tcp;
            smtp_expect_greeting(&mut plain).is_ok()
                && smtp_hello(&mut plain, &name).is_ok_and(|ehlo| ehlo.iter().any(|l| l.eq_ignore_ascii_case("STARTTLS")))
                && smtp_cmd(&mut plain, "STARTTLS", 220).is_ok()
                && tls(host, "", plain).is_ok()
        }
        Security::Auto | Security::Unencrypted => false,
    }
}

/// Envoie un message déjà préparé par `mail_core::compose::smtp_data`.
///
/// # Errors
///
/// L'échec, avec ce qu'il dit du message ([`SendFate`]) : rien n'est parti
/// tant que le contenu n'a pas été transmis en entier.
pub(crate) fn send_smtp(cfg: &ServerConfig, from: &str, recipients: &[String], data: &[u8]) -> Result<Security, SmtpFailure> {
    let mut c = smtp_open(cfg).map_err(SmtpError::before_data)?;
    smtp_transaction(c.stream.as_mut(), &c.extensions, from, recipients, data)?;
    Ok(c.security)
}

/// Extension annoncée par `EHLO` (premier mot de la ligne, ex. `SMTPUTF8`).
fn has_extension(ehlo: &[String], name: &str) -> bool {
    ehlo.iter().any(|l| l.split_whitespace().next().is_some_and(|w| w.eq_ignore_ascii_case(name)))
}

/// `MAIL FROM`, `RCPT TO`, `DATA` et `QUIT` sur une connexion authentifiée.
/// Une adresse accentuée avant le @ demande SMTPUTF8 (RFC 6531, lot H2) : sans
/// cette extension, l'envoi est refusé avant `MAIL FROM`, rien n'est envoyé.
///
/// Ce que l'échec dit du message (lot BE2) : tant que le contenu n'est pas
/// transmis en entier, rien n'est parti ; ensuite, sans réponse du serveur,
/// le message est peut-être en route ([`SendFate::Uncertain`]).
fn smtp_transaction(s: &mut dyn Stream, ehlo: &[String], from: &str, recipients: &[String], data: &[u8]) -> Result<(), SmtpFailure> {
    let utf8 = !from.is_ascii() || recipients.iter().any(|r| !r.is_ascii());
    if utf8 && !has_extension(ehlo, "SMTPUTF8") {
        let _ = smtp_cmd(s, "QUIT", 221);
        return Err(SmtpError::unsupported(
            tr!("Le serveur d'envoi n'accepte pas les adresses accentuées avant le @ (extension SMTPUTF8 absente).").into(),
        )
        .before_data());
    }
    let mail_from = if utf8 { format!("MAIL FROM:<{from}> SMTPUTF8") } else { format!("MAIL FROM:<{from}>") };
    smtp_cmd(s, &mail_from, 250).map_err(|e| {
        let message = tr!("Expéditeur refusé par le serveur : {e}", e = e);
        e.context(message).before_data()
    })?;
    for r in recipients {
        smtp_cmd_codes(s, &format!("RCPT TO:<{r}>"), &[250, 251]).map_err(|e| {
            let message = tr!("Destinataire refusé ({r}) : {e}", r = r, e = e);
            e.context(message).before_data()
        })?;
    }
    smtp_cmd(s, "DATA", 354).map_err(SmtpError::before_data)?;
    // Contenu transmis en partie seulement : sans la ligne finale « . », le
    // serveur l'abandonne ; rien n'est parti.
    s.write_all(data).map_err(|e| SmtpError::from(tr!("SMTP : {e}", e = e)).before_data())?;
    // Au-delà, le contenu a pu arriver en entier : sans réponse, l'issue est inconnue.
    let uncertain = |e: String| SmtpFailure { fate: SendFate::Uncertain, message: e };
    s.flush().map_err(|e| uncertain(tr!("SMTP : {e}", e = e)))?;
    let (code, lines) = smtp_reply(s).map_err(uncertain)?;
    if code != 250 {
        return Err(SmtpError::reply(code, tr!("Message refusé par le serveur : {code} {reply}", code = code, reply = lines.join(" ")))
            .before_data());
    }
    let _ = smtp_cmd(s, "QUIT", 221);
    Ok(())
}

/// Connexion SMTP authentifiée, prête pour `MAIL FROM`.
struct SmtpConnection {
    stream: Box<dyn Stream>,
    security: Security,
    /// Extensions annoncées par `EHLO` (lot H2 : `SMTPUTF8`).
    extensions: Vec<String>,
}

/// Ouvre une [`SmtpConnection`] : connexion, chiffrement, `EHLO` et authentification.
fn smtp_open(cfg: &ServerConfig) -> Result<SmtpConnection, SmtpError> {
    let secret = secret(cfg)?;
    let host = cfg.host.trim();
    let security = resolve(cfg.security, cfg.port, 465);
    let tcp = smtp_tcp(host, cfg.port)?;
    let name = hello_name(&tcp);
    let mut stream: Box<dyn Stream> = match security {
        Security::SslTls => Box::new(tls(host, &cfg.pinned_cert, tcp)?),
        Security::StartTls => {
            let mut plain = tcp;
            smtp_expect_greeting(&mut plain)?;
            let ehlo = smtp_hello(&mut plain, &name)?;
            if !ehlo.iter().any(|l| l.eq_ignore_ascii_case("STARTTLS")) {
                return Err(SmtpError::unsupported(tr!(
                    "{host}:{port} ne propose pas STARTTLS. Essayez SSL/TLS (port 465).",
                    host = host,
                    port = cfg.port
                )));
            }
            smtp_cmd(&mut plain, "STARTTLS", 220)?;
            Box::new(tls(host, &cfg.pinned_cert, plain)?)
        }
        Security::Unencrypted | Security::Auto => Box::new(tcp),
    };
    if security != Security::StartTls {
        smtp_expect_greeting(stream.as_mut())?;
    }
    let ehlo = smtp_hello(stream.as_mut(), &name)?;
    if let Err(e) = smtp_auth(stream.as_mut(), &ehlo, cfg.username.trim(), &secret, cfg.auth) {
        if cfg.auth == AuthMethod::OAuth2 {
            oauth_refused(cfg, cfg.username.trim());
        }
        return Err(e);
    }
    Ok(SmtpConnection { stream, security, extensions: ehlo })
}

/// Jeton `OAuth2` refusé par un serveur de courrier : voir `access_refused`.
fn oauth_refused(cfg: &ServerConfig, user: &str) {
    if crate::google::is_google_host(&cfg.host) {
        crate::google::access_refused(user);
    } else {
        crate::oauth::access_refused(user);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn smtp(host: &str, auth: AuthMethod) -> ServerConfig {
        ServerConfig {
            host: host.into(),
            port: 587,
            security: Security::StartTls,
            auth,
            username: "f@outlook.fr".into(),
            password: String::new(),
            pinned_cert: String::new(),
        }
    }

    /// Serveur SMTP joué d'avance : ses réponses, et ce que le client écrit.
    struct Scripted {
        replies: std::io::Cursor<Vec<u8>>,
        sent: Vec<u8>,
    }

    impl Scripted {
        fn new(replies: &str) -> Self {
            Self { replies: std::io::Cursor::new(replies.as_bytes().to_vec()), sent: Vec::new() }
        }
        fn sent(&self) -> String {
            String::from_utf8_lossy(&self.sent).into_owned()
        }
    }

    impl Read for Scripted {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            self.replies.read(buf)
        }
    }

    impl Write for Scripted {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.sent.extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    /// Certificat auto-signé pour 127.0.0.1, comme celui de Proton Mail Bridge :
    /// identité du serveur de test et certificat en DER.
    ///
    /// L'identité passe par un PKCS#12 : sous Windows (schannel),
    /// `Identity::from_pkcs8` n'importe que des clés RSA, et rcgen génère une
    /// clé ECDSA P-256. Windows range la clé importée dans le profil de
    /// l'utilisateur, protégé par DPAPI : l'agent Jenkins doit donc tourner
    /// avec son mot de passe (pas en connexion S4U), voir docs/CI.md § 4.
    fn self_signed() -> (native_tls::Identity, Vec<u8>) {
        const ALIAS: &str = "serveur de test";
        const PASSWORD: &str = "test";
        let key = rcgen::KeyPair::generate().expect("clé de test");
        let params = rcgen::CertificateParams::new(vec!["127.0.0.1".to_owned()]).expect("paramètres du certificat");
        let cert = params.self_signed(&key).expect("certificat de test");
        let der = cert.der().to_vec();
        let chain = p12_keystore::PrivateKeyChain::new(
            ALIAS,
            p12_keystore::PrivateKey::from_der(&key.serialize_der()).expect("clé de test en PKCS#8"),
            [p12_keystore::Certificate::from_der(&der).expect("certificat de test en DER")],
        );
        let mut store = p12_keystore::KeyStore::new();
        store.add_entry(ALIAS, p12_keystore::KeyStoreEntry::PrivateKeyChain(chain));
        let pfx = store.writer(PASSWORD).write().expect("PKCS#12 du serveur de test");
        let identity = native_tls::Identity::from_pkcs12(&pfx, PASSWORD).expect("identité du serveur de test");
        (identity, der)
    }

    /// Serveur SSL/TLS d'une seule connexion sur 127.0.0.1 ; rend son port.
    fn serve_once(identity: native_tls::Identity) -> u16 {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("port local");
        let port = listener.local_addr().expect("adresse locale").port();
        let acceptor = native_tls::TlsAcceptor::new(identity).expect("accepteur TLS");
        std::thread::spawn(move || {
            if let Ok((stream, _)) = listener.accept() {
                if let Ok(mut tls) = acceptor.accept(stream) {
                    let _ = tls.write_all(b"* OK\r\n");
                }
            }
        });
        port
    }

    fn connect_pinned(pin: &str) -> Result<(), String> {
        let (identity, _) = self_signed();
        let port = serve_once(identity);
        let stream = TcpStream::connect(("127.0.0.1", port)).map_err(|e| e.to_string())?;
        tls("127.0.0.1", pin, stream).map(drop)
    }

    #[test]
    fn i3_empreintes() {
        // SHA-256 de « abc » (FIPS 180-2, annexe B.1).
        let abc = fingerprint(b"abc");
        assert!(abc.starts_with("BA:78:16:BF:8F:01:CF:EA:") && abc.ends_with(":F2:00:15:AD"), "{abc}");
        assert!(is_fingerprint(&abc) && is_fingerprint(&abc.to_lowercase()));
        assert!(!is_fingerprint(&abc[3..]) && !is_fingerprint(&abc.replace(':', "")) && !is_fingerprint(&abc.replace("BA", "ZZ")));
        assert!(is_loopback("127.0.0.1") && is_loopback("::1") && is_loopback("127.0.0.2"));
        assert!(!is_loopback("localhost") && !is_loopback("192.168.1.10") && !is_loopback("imap.exemple.fr"));
    }

    #[test]
    fn i3_certificat_epingle() {
        // L'empreinte du certificat du serveur : la connexion passe.
        let (identity, der) = self_signed();
        let port = serve_once(identity);
        let stream = TcpStream::connect(("127.0.0.1", port)).expect("connexion locale");
        let mut tls = tls("127.0.0.1", &fingerprint(&der).to_lowercase(), stream).expect("certificat épinglé accepté");
        let mut greeting = [0u8; 6];
        tls.read_exact(&mut greeting).expect("accueil du serveur");
        assert_eq!(&greeting, b"* OK\r\n");

        // Une autre empreinte : refus, rien n'est envoyé.
        let other = fingerprint(b"autre certificat");
        let e = connect_pinned(&other).expect_err("empreinte différente");
        assert!(e.contains("a changé") && e.contains(&other), "{e}");

        // Sans empreinte, un certificat auto-signé reste refusé par la bibliothèque du système.
        assert!(connect_pinned("").is_err(), "certificat auto-signé accepté sans épinglage");
    }

    #[test]
    fn i3_epinglage_hors_boucle_locale_refuse() {
        // Refusé avant toute négociation : aucun octet n'est écrit.
        let stream = std::io::Cursor::new(Vec::new());
        let e = tls("imap.exemple.fr", &fingerprint(b"x"), stream).expect_err("hors de 127.0.0.1");
        assert!(e.contains("127.0.0.1"), "{e}");
    }

    #[test]
    fn i3_compte_avec_certificat_epingle() {
        use crate::config::AccountConfig;
        let server = |host: &str, port: u16, pin: &str| ServerConfig {
            host: host.into(),
            port,
            security: Security::StartTls,
            auth: AuthMethod::Normal,
            username: "moi@proton.me".into(),
            password: "mot de passe de Bridge".into(),
            pinned_cert: pin.into(),
        };
        let pin = fingerprint(b"bridge");
        let account = |imap: ServerConfig| AccountConfig {
            id: String::new(),
            name: "Proton".into(),
            email: "moi@proton.me".into(),
            display_name: String::new(),
            color: "#000".into(),
            imap,
            smtp: server("127.0.0.1", 1025, &pin),
            smtp_same_credentials: true,
            oauth_client_id: String::new(),
            dav_url: String::new(),
            card_url: String::new(),
            dav_site: String::new(),
            offline_bodies: true,
        };
        assert!(account(server("127.0.0.1", 1143, &pin)).validate().is_ok());
        assert!(account(server("imap.exemple.fr", 993, &pin)).validate().is_err(), "épinglage hors de la boucle locale");
        assert!(account(server("127.0.0.1", 1143, "AB:CD")).validate().is_err(), "empreinte tronquée");
        let mut clear = server("127.0.0.1", 1143, &pin);
        clear.security = Security::Unencrypted;
        assert!(account(clear).validate().is_err(), "épinglage sans chiffrement");
    }

    #[test]
    fn h2_smtputf8() {
        let ok = "250 ok\r\n250 ok\r\n354 go\r\n250 queued\r\n221 bye\r\n";
        let data = "To: rené@x.fr\r\n\r\nBonjour\r\n.\r\n".as_bytes();
        let ehlo = vec!["mail.example".to_string(), "8BITMIME".into(), "SMTPUTF8".into(), "SIZE 1000".into()];

        // Adresse accentuée et serveur qui annonce SMTPUTF8 : le paramètre est donné.
        let mut s = Scripted::new(ok);
        smtp_transaction(&mut s, &ehlo, "moi@x.fr", &["rené@x.fr".into()], data).unwrap();
        assert!(s.sent().starts_with("MAIL FROM:<moi@x.fr> SMTPUTF8\r\nRCPT TO:<rené@x.fr>\r\n"), "{}", s.sent());

        // Adresses en ASCII : envoi ordinaire, sans le paramètre.
        let mut s = Scripted::new(ok);
        smtp_transaction(&mut s, &ehlo, "moi@x.fr", &["a@x.fr".into()], data).unwrap();
        assert!(s.sent().starts_with("MAIL FROM:<moi@x.fr>\r\n"), "{}", s.sent());

        // Serveur sans SMTPUTF8 : refus clair, aucune adresse envoyée.
        let mut s = Scripted::new("221 bye\r\n");
        let err = smtp_transaction(&mut s, &ehlo[..2], "moi@x.fr", &["rené@x.fr".into()], data).unwrap_err();
        assert!(err.message().contains("SMTPUTF8"), "{err}");
        assert_eq!(err.fate, SendFate::Refused, "un nouvel essai échouerait de même");
        assert_eq!(s.sent(), "QUIT\r\n", "ni MAIL FROM ni RCPT TO");
        assert!(!has_extension(&["SMTPUTF8X".into()], "SMTPUTF8"), "nom exact");
    }

    #[test]
    fn be2_ce_que_l_echec_dit_du_message() {
        let data = b"To: a@x.fr\r\n\r\nBonjour\r\n.\r\n";
        let ehlo = vec!["mail.example".to_string()];
        let fate = |replies: &str| {
            let mut s = Scripted::new(replies);
            smtp_transaction(&mut s, &ehlo, "moi@x.fr", &["a@x.fr".into()], data).unwrap_err().fate
        };
        // Avant le contenu : rien n'est parti ; seul un refus temporaire ou une panne se retente.
        assert_eq!(fate("451 occupé\r\n"), SendFate::Retry, "expéditeur refusé pour l'instant");
        assert_eq!(fate("250 ok\r\n550 inconnu\r\n"), SendFate::Refused, "destinataire refusé");
        assert_eq!(fate("250 ok\r\n450 boîte occupée\r\n"), SendFate::Retry);
        assert_eq!(fate("250 ok\r\n250 ok\r\n"), SendFate::Retry, "connexion fermée avant DATA");
        // Contenu transmis : la réponse finale décide ; sans elle, on ne sait pas.
        assert_eq!(fate("250 ok\r\n250 ok\r\n354 go\r\n452 plus de place\r\n"), SendFate::Retry);
        assert_eq!(fate("250 ok\r\n250 ok\r\n354 go\r\n554 refusé\r\n"), SendFate::Refused);
        assert_eq!(fate("250 ok\r\n250 ok\r\n354 go\r\n"), SendFate::Uncertain, "coupé avant la réponse finale");
        // Erreur d'authentification ou serveur qui ne propose pas ce qu'il faut : définitif.
        assert_eq!(SmtpError::reply(535, "refusé".into()).before_data().fate, SendFate::Refused);
        assert_eq!(SmtpError::reply(454, "réessayez".into()).before_data().fate, SendFate::Retry);
        assert_eq!(SmtpError::unsupported("pas de STARTTLS".into()).before_data().fate, SendFate::Refused);
        assert_eq!(SmtpError::from("délai dépassé".to_string()).before_data().fate, SendFate::Retry);
    }

    #[test]
    fn s14_adresse_locale_pas_annoncee() {
        let ip = |s: &str| s.parse::<std::net::IpAddr>().unwrap();
        assert_eq!(hello_literal(ip("192.168.1.20")), "[127.0.0.1]");
        assert_eq!(hello_literal(ip("10.0.0.5")), "[127.0.0.1]");
        assert_eq!(hello_literal(ip("fd12::5")), "[127.0.0.1]");
        assert_eq!(hello_literal(ip("fe80::1")), "[127.0.0.1]");
        assert_eq!(hello_literal(ip("::ffff:192.168.1.20")), "[127.0.0.1]");
        assert_eq!(hello_literal(ip("203.0.113.7")), "[203.0.113.7]", "adresse publique : celle que le serveur voit déjà");
        assert_eq!(hello_literal(ip("2001:db8::1")), "[IPv6:2001:db8::1]");
    }

    #[test]
    fn s15_jeton_oauth_pour_le_seul_fournisseur() {
        let cfg = |host: &str, security: Security| ServerConfig {
            host: host.into(),
            port: 993,
            security,
            auth: AuthMethod::OAuth2,
            username: "quelqu-un@outlook.com".into(),
            password: String::new(),
            pinned_cert: String::new(),
        };
        // Refusés avant toute lecture du trousseau.
        let err = secret(&cfg("imap.autre.example", Security::SslTls)).unwrap_err();
        assert!(err.contains("OAuth2"), "{err}");
        let err = secret(&cfg("outlook.office365.com", Security::Unencrypted)).unwrap_err();
        assert!(err.contains("OAuth2"), "{err}");
    }

    #[test]
    fn serveurs_d_outlook_com() {
        assert!(is_microsoft_host("smtp-mail.outlook.com"), "Outlook.com");
        assert!(is_microsoft_host("SMTP.Office365.com."), "O365");
        assert!(!is_microsoft_host("outlook.com.example"), "autre domaine");
        assert!(!is_microsoft_host("monoutlook.com"), "nom proche");
        assert!(!is_microsoft_host("smtp.mailo.com"), "autre service");
    }

    #[test]
    fn envoi_smtp_coupe_par_outlook_com() {
        let refus = "SMTP : connexion OAuth2 refusée (535 5.7.139 Authentication unsuccessful, \
                     SmtpClientAuthentication is disabled for the Mailbox.)";
        assert!(smtp_disabled_by_service(&smtp("smtp-mail.outlook.com", AuthMethod::OAuth2), refus));
        // Mot de passe, compte Google ou autre refus : pas de repli par l'API.
        assert!(!smtp_disabled_by_service(&smtp("smtp-mail.outlook.com", AuthMethod::Normal), refus));
        assert!(!smtp_disabled_by_service(&smtp("smtp.gmail.com", AuthMethod::OAuth2), refus));
        assert!(!smtp_disabled_by_service(&smtp("smtp-mail.outlook.com", AuthMethod::OAuth2), "535 5.7.3 Authentication unsuccessful"));
    }
}
