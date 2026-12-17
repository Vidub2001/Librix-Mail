//! Réponse automatique d'absence (lot AB) : un script Sieve (RFC 5228,
//! extension `vacation` de la RFC 5230) déposé par `ManageSieve` (RFC 5804) sur
//! le serveur IMAP du compte.
//!
//! Garde-fous :
//! - le mot de passe IMAP ne part que vers le service `ManageSieve` du même
//!   serveur (même hôte, port 4190), et seulement après `STARTTLS` réussi
//!   (même règle que l'audit S17 pour les agendas) ;
//! - Librix Mail n'écrit que son propre script, `librixmail` : un autre script
//!   actif n'est ni modifié ni supprimé ; Librix Mail ne prend sa place
//!   qu'après confirmation, et le réactive quand l'absence prend fin ;
//! - les réglages sont gardés dans un commentaire du script : ils suivent le
//!   compte d'un ordinateur à l'autre.

use std::fmt::Write as _;
use std::io::{BufRead, BufReader, Read, Write};

use serde::{Deserialize, Serialize};

use crate::config::{AccountConfig, AuthMethod};
use crate::transport::{self, Stream};

/// Nom du script de Librix Mail sur le serveur.
pub(crate) const SCRIPT_NAME: &str = "librixmail";
/// Port `ManageSieve` (RFC 5804, § 1.8).
const PORT: u16 = 4190;
/// Délai de connexion au service d'absence (lot RC3, mesure du 14 décembre
/// 2026 : un serveur qui l'ignore sans répondre, comme mail.mailo.com, faisait
/// attendre les 15 s de toute connexion avant de passer à la réponse par
/// Librix Mail ; un serveur qui l'offre répond en quelques centaines de ms).
const CONNECT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(3);

/// Serveurs dont le service d'absence n'a pas répondu depuis le lancement
/// (lot RC3) : pas de nouvel essai avant le prochain lancement, Librix Mail
/// répond lui-même tout de suite.
static WITHOUT_SIEVE: std::sync::Mutex<std::collections::BTreeSet<String>> = std::sync::Mutex::new(std::collections::BTreeSet::new());

/// Vrai si le service d'absence de `host` n'a pas répondu depuis le lancement.
fn known_without_sieve(host: &str) -> bool {
    // Verrou empoisonné : on réessaie le serveur, rien de plus.
    WITHOUT_SIEVE.lock().is_ok_and(|hosts| hosts.contains(&host.to_ascii_lowercase()))
}

/// Retient que le service d'absence de `host` n'a pas répondu.
fn note_without_sieve(host: &str) {
    if let Ok(mut hosts) = WITHOUT_SIEVE.lock() {
        hosts.insert(host.to_ascii_lowercase());
    }
}
/// Repère de la ligne de réglages, en tête du script.
const SETTINGS_MARK: &str = "# librixmail-settings: ";
/// Plafonds d'une réponse du serveur : ligne, et script relu.
const MAX_LINE: usize = 64 * 1024;
const MAX_LITERAL: usize = 1024 * 1024;
/// Plafonds de ce que l'utilisateur saisit, et des adresses de ses contacts.
const MAX_SUBJECT: usize = 200;
const MAX_MESSAGE: usize = 10_000;
const MAX_CONTACTS: usize = 2_000;
/// Délai entre deux réponses au même expéditeur : de 1 à 30 jours.
const MIN_DAYS: u32 = 1;
const MAX_DAYS: u32 = 30;

/// Réglages de l'absence d'un compte, gardés dans le script.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct Absence {
    pub enabled: bool,
    pub subject: String,
    pub message: String,
    /// Premier jour (`AAAA-MM-JJ`, heure de cet ordinateur) ; vide : dès maintenant.
    pub start: String,
    /// Dernier jour, compris ; vide : jusqu'à ce qu'on l'arrête.
    pub end: String,
    /// Répondre seulement aux adresses du carnet.
    pub contacts_only: bool,
    /// Une réponse par expéditeur tous les `days` jours.
    pub days: u32,
    /// Script actif avant que Librix Mail ne prenne sa place, réactivé à la fin.
    pub previous: String,
}

// ---------------------------------------------------------------- script

/// Chaîne Sieve entre guillemets (RFC 5228, § 2.4.2), sans caractère de contrôle.
fn quoted(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars().filter(|c| !c.is_control()) {
        if c == '"' || c == '\\' {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

/// Liste Sieve de chaînes : `["a", "b"]`.
fn string_list(items: &[String]) -> String {
    format!("[{}]", items.iter().map(String::as_str).map(quoted).collect::<Vec<_>>().join(", "))
}

/// Texte sur plusieurs lignes (`text:` … `.`, RFC 5228, § 2.4.2) : fins de
/// ligne CRLF, ligne commençant par un point doublée.
fn multiline(text: &str) -> String {
    let mut out = String::from("text:\r\n");
    for line in text.replace("\r\n", "\n").replace('\r', "\n").split('\n') {
        let line: String = line.chars().filter(|c| *c == '\t' || !c.is_control()).collect();
        if line.starts_with('.') {
            out.push('.');
        }
        out.push_str(&line);
        out.push_str("\r\n");
    }
    out.push_str(".\r\n");
    out
}

/// Date `AAAA-MM-JJ` valide ?
fn valid_day(s: &str) -> bool {
    s.len() == 10 && s.parse::<jiff::civil::Date>().is_ok()
}

/// Adresse utilisable dans une liste Sieve : sans espace, guillemet ni barre oblique inverse.
fn plain_address(s: &str) -> Option<String> {
    let s = s.trim();
    let ok = s.len() <= 254
        && s.split_once('@').is_some_and(|(local, domain)| !local.is_empty() && domain.contains('.'))
        && !s.chars().any(|c| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\\' | '<' | '>' | ',' | ';'));
    ok.then(|| s.to_lowercase())
}

/// Fuseau de cet ordinateur au premier jour de l'absence, pour `currentdate`
/// (`+0100`) ; celui d'aujourd'hui sans date de début.
pub(crate) fn zone_on(start: &str) -> String {
    let at = start
        .parse::<jiff::civil::Date>()
        .ok()
        .and_then(|d| d.at(12, 0, 0, 0).to_zoned(jiff::tz::TimeZone::system()).ok())
        .map_or_else(|| jiff::Zoned::now().offset().seconds(), |z| z.offset().seconds());
    let sign = if at < 0 { '-' } else { '+' };
    let minutes = at.unsigned_abs() / 60;
    format!("{sign}{:02}{:02}", minutes / 60, minutes % 60)
}

/// Vérifie les réglages et les rend utilisables : objet sur une ligne, délai
/// borné, dates dans l'ordre.
///
/// # Errors
///
/// Message à afficher (traduit).
pub(crate) fn checked(mut a: Absence) -> Result<Absence, String> {
    a.subject = a.subject.chars().filter(|c| !c.is_control()).take(MAX_SUBJECT).collect::<String>().trim().to_string();
    a.message = a.message.trim_end().to_string();
    a.start = a.start.trim().to_string();
    a.end = a.end.trim().to_string();
    a.days = a.days.clamp(MIN_DAYS, MAX_DAYS);
    if a.message.chars().count() > MAX_MESSAGE {
        return Err(tr!("Message d'absence trop long ({max} caractères au plus).", max = MAX_MESSAGE));
    }
    if a.enabled && a.message.trim().is_empty() {
        return Err(tr!("Écrivez le message envoyé en réponse.").into());
    }
    for day in [&a.start, &a.end] {
        if !day.is_empty() && !valid_day(day) {
            return Err(tr!("Date illisible : {day}", day = day));
        }
    }
    if !a.start.is_empty() && !a.end.is_empty() && a.end < a.start {
        return Err(tr!("La fin de l'absence est avant son début.").into());
    }
    Ok(a)
}

/// Script Sieve de l'absence `a` (déjà passée par [`checked`]) : `own`, les
/// adresses du compte (pour que le serveur reconnaisse un message qui lui est
/// adressé) ; `contacts`, les adresses du carnet (réponse aux seuls contacts) ;
/// `zone`, le fuseau des dates. Absence arrêtée : seulement les réglages.
pub(crate) fn script(a: &Absence, own: &[String], contacts: &[String], zone: &str) -> String {
    let settings = serde_json::to_string(a).unwrap_or_default();
    let mut out = String::new();
    out.push_str("# Réponse automatique d'absence, écrite par Librix Mail (Paramètres › Absence).\r\n");
    out.push_str("# Ce script est réécrit à chaque changement : modifiez l'absence dans Librix Mail.\r\n");
    out.push_str(SETTINGS_MARK);
    out.push_str(&settings);
    out.push_str("\r\n");
    if !a.enabled {
        return out;
    }
    let dated = !a.start.is_empty() || !a.end.is_empty();
    out.push_str(if dated { "require [\"vacation\", \"date\", \"relational\"];\r\n" } else { "require [\"vacation\"];\r\n" });
    let mut tests = Vec::new();
    if !a.start.is_empty() {
        tests.push(format!("currentdate :zone {} :value \"ge\" \"date\" {}", quoted(zone), quoted(&a.start)));
    }
    if !a.end.is_empty() {
        tests.push(format!("currentdate :zone {} :value \"le\" \"date\" {}", quoted(zone), quoted(&a.end)));
    }
    if a.contacts_only {
        let mut addresses: Vec<String> = contacts.iter().map(String::as_str).filter_map(plain_address).collect();
        addresses.sort();
        addresses.dedup();
        addresses.truncate(MAX_CONTACTS);
        // Carnet vide : aucune réponse plutôt qu'une réponse à tous.
        if addresses.is_empty() {
            addresses.push("aucun-contact@librixmail.invalid".into());
        }
        tests.push(format!("address :is :all \"from\" {}", string_list(&addresses)));
    }
    let own: Vec<String> = own.iter().map(String::as_str).filter_map(plain_address).collect();
    let mut action = format!("vacation :days {}", a.days.clamp(MIN_DAYS, MAX_DAYS));
    if !a.subject.is_empty() {
        let _ = write!(action, " :subject {}", quoted(&a.subject));
    }
    if !own.is_empty() {
        let _ = write!(action, " :addresses {}", string_list(&own));
    }
    action.push(' ');
    action.push_str(&multiline(&a.message));
    action.push(';');
    if tests.is_empty() {
        out.push_str(&action);
        out.push_str("\r\n");
    } else {
        let _ = write!(out, "if allof ({}) {{\r\n", tests.join(", "));
        out.push_str(&action);
        out.push_str("\r\n}\r\n");
    }
    out
}

/// Réglages relus dans un script de Librix Mail ; `None` pour un autre script.
pub(crate) fn settings_of(script: &str) -> Option<Absence> {
    script.lines().find_map(|line| line.strip_prefix(SETTINGS_MARK)).and_then(|json| serde_json::from_str(json.trim()).ok())
}

// ---------------------------------------------------------------- protocole

/// Élément d'une ligne de réponse `ManageSieve`.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Token {
    Atom(String),
    /// Chaîne entre guillemets ou littérale (`{N}`).
    Str(String),
    Open,
    Close,
}

/// Fin d'une réponse : `OK`, `NO` ou `BYE`, avec son texte.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Reply {
    ok: bool,
    text: String,
}

/// Ce que le serveur annonce (RFC 5804, § 1.7).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Capabilities {
    pub starttls: bool,
    /// Extensions Sieve (`vacation`, `date`…), en minuscules.
    pub sieve: Vec<String>,
    /// Mécanismes SASL, en majuscules.
    pub sasl: Vec<String>,
}

/// Session `ManageSieve` sur un flux déjà ouvert.
pub(crate) struct Session<S: Read + Write> {
    stream: BufReader<S>,
}

impl<S: Read + Write> Session<S> {
    /// Lit les capacités annoncées à l'ouverture (ou après `STARTTLS`).
    ///
    /// # Errors
    ///
    /// Réponse illisible, refus ou connexion coupée.
    pub(crate) fn open(stream: S) -> Result<(Self, Capabilities), String> {
        let mut session = Self { stream: BufReader::new(stream) };
        let caps = session.capabilities()?;
        Ok((session, caps))
    }

    pub(crate) fn into_inner(self) -> S {
        self.stream.into_inner()
    }

    fn send(&mut self, command: &str) -> Result<(), String> {
        let w = self.stream.get_mut();
        w.write_all(command.as_bytes())
            .and_then(|()| w.write_all(b"\r\n"))
            .and_then(|()| w.flush())
            .map_err(|e| tr!("ManageSieve : {e}", e = e))
    }

    fn read_raw_line(&mut self) -> Result<String, String> {
        let mut line = Vec::new();
        let limit = u64::try_from(MAX_LINE + 1).unwrap_or(u64::MAX);
        let read = (&mut self.stream).take(limit).read_until(b'\n', &mut line).map_err(|e| tr!("ManageSieve : {e}", e = e))?;
        if read == 0 {
            return Err(tr!("ManageSieve : connexion fermée par le serveur").into());
        }
        if line.len() > MAX_LINE {
            return Err(tr!("ManageSieve : réponse démesurée").into());
        }
        while line.last().is_some_and(|b| *b == b'\n' || *b == b'\r') {
            line.pop();
        }
        Ok(String::from_utf8_lossy(&line).into_owned())
    }

    /// Une ligne logique de réponse, littéraux compris (`{N}` en fin de ligne,
    /// suivis de N octets puis de la suite de la ligne).
    fn read_tokens(&mut self) -> Result<Vec<Token>, String> {
        let mut tokens = Vec::new();
        let mut line = self.read_raw_line()?;
        loop {
            let literal = tokenize(&line, &mut tokens)?;
            let Some(size) = literal else { return Ok(tokens) };
            if size > MAX_LITERAL {
                return Err(tr!("ManageSieve : réponse démesurée").into());
            }
            let mut data = vec![0; size];
            self.stream.read_exact(&mut data).map_err(|e| tr!("ManageSieve : {e}", e = e))?;
            tokens.push(Token::Str(String::from_utf8_lossy(&data).into_owned()));
            line = self.read_raw_line()?;
        }
    }

    /// Lignes de données jusqu'à la réponse finale.
    fn response(&mut self) -> Result<(Vec<Vec<Token>>, Reply), String> {
        let mut data = Vec::new();
        loop {
            let tokens = self.read_tokens()?;
            if let Some(reply) = final_reply(&tokens) {
                return Ok((data, reply));
            }
            if data.len() > 10_000 {
                return Err(tr!("ManageSieve : réponse démesurée").into());
            }
            data.push(tokens);
        }
    }

    fn expect_ok(&mut self) -> Result<Vec<Vec<Token>>, String> {
        let (data, reply) = self.response()?;
        if reply.ok {
            Ok(data)
        } else {
            Err(tr!("refusé par le serveur : {text}", text = reply.text))
        }
    }

    fn capabilities(&mut self) -> Result<Capabilities, String> {
        let lines = self.expect_ok()?;
        let mut caps = Capabilities::default();
        for line in lines {
            let mut strings = line.into_iter().filter_map(|t| match t {
                Token::Str(s) | Token::Atom(s) => Some(s),
                Token::Open | Token::Close => None,
            });
            let name = strings.next().unwrap_or_default().to_ascii_uppercase();
            let value = strings.next().unwrap_or_default();
            match name.as_str() {
                "STARTTLS" => caps.starttls = true,
                "SIEVE" => caps.sieve = value.split_whitespace().map(str::to_ascii_lowercase).collect(),
                "SASL" => caps.sasl = value.split_whitespace().map(str::to_ascii_uppercase).collect(),
                _ => {}
            }
        }
        Ok(caps)
    }

    /// `STARTTLS` accepté : le flux est prêt pour la négociation TLS.
    pub(crate) fn starttls(&mut self) -> Result<(), String> {
        self.send("STARTTLS")?;
        self.expect_ok().map(|_| ())
    }

    /// Identification `PLAIN` (RFC 4616).
    pub(crate) fn authenticate_plain(&mut self, user: &str, password: &str) -> Result<(), String> {
        let token = imap_lite::base64_encode(format!("\0{user}\0{password}").as_bytes());
        self.send(&format!("AUTHENTICATE \"PLAIN\" \"{token}\""))?;
        let (_, reply) = self.response()?;
        if reply.ok {
            Ok(())
        } else {
            Err(tr!("Identifiant ou mot de passe refusé par le service d'absence ({text})", text = reply.text))
        }
    }

    /// Scripts du compte : (nom, actif).
    pub(crate) fn list_scripts(&mut self) -> Result<Vec<(String, bool)>, String> {
        self.send("LISTSCRIPTS")?;
        let lines = self.expect_ok()?;
        Ok(lines
            .into_iter()
            .filter_map(|line| {
                let mut it = line.into_iter();
                let Some(Token::Str(name)) = it.next() else { return None };
                let active = it.any(|t| matches!(t, Token::Atom(a) if a.eq_ignore_ascii_case("ACTIVE")));
                Some((name, active))
            })
            .collect())
    }

    pub(crate) fn get_script(&mut self, name: &str) -> Result<String, String> {
        self.send(&format!("GETSCRIPT {}", quoted(name)))?;
        let lines = self.expect_ok()?;
        Ok(lines.into_iter().flatten().find_map(|t| if let Token::Str(s) = t { Some(s) } else { None }).unwrap_or_default())
    }

    /// Dépose un script ; le serveur le vérifie et refuse une erreur de syntaxe.
    pub(crate) fn put_script(&mut self, name: &str, content: &str) -> Result<(), String> {
        let w = self.stream.get_mut();
        let head = format!("PUTSCRIPT {} {{{}+}}\r\n", quoted(name), content.len());
        w.write_all(head.as_bytes())
            .and_then(|()| w.write_all(content.as_bytes()))
            .and_then(|()| w.write_all(b"\r\n"))
            .and_then(|()| w.flush())
            .map_err(|e| tr!("ManageSieve : {e}", e = e))?;
        self.expect_ok().map(|_| ())
    }

    /// Active un script ; nom vide : plus aucun script actif.
    pub(crate) fn set_active(&mut self, name: &str) -> Result<(), String> {
        self.send(&format!("SETACTIVE {}", quoted(name)))?;
        self.expect_ok().map(|_| ())
    }

    pub(crate) fn logout(mut self) {
        let _ = self.send("LOGOUT").and_then(|()| self.response().map(|_| ()));
    }
}

/// Découpe une ligne en éléments ; rend la taille d'un littéral qui la termine.
fn tokenize(line: &str, tokens: &mut Vec<Token>) -> Result<Option<usize>, String> {
    let mut chars = line.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        match c {
            ' ' | '\t' => {}
            '(' => tokens.push(Token::Open),
            ')' => tokens.push(Token::Close),
            '"' => {
                let mut s = String::new();
                let mut closed = false;
                while let Some((_, c)) = chars.next() {
                    match c {
                        '\\' => {
                            if let Some((_, next)) = chars.next() {
                                s.push(next);
                            }
                        }
                        '"' => {
                            closed = true;
                            break;
                        }
                        c => s.push(c),
                    }
                }
                if !closed {
                    return Err(tr!("ManageSieve : réponse illisible").into());
                }
                tokens.push(Token::Str(s));
            }
            '{' => {
                let rest = &line[i + 1..];
                let close = rest.find('}').ok_or_else(|| tr!("ManageSieve : réponse illisible").to_string())?;
                if !rest[close + 1..].trim().is_empty() {
                    return Err(tr!("ManageSieve : réponse illisible").into());
                }
                let size =
                    rest[..close].trim_end_matches('+').parse::<usize>().map_err(|_| tr!("ManageSieve : réponse illisible").to_string())?;
                return Ok(Some(size));
            }
            _ => {
                let mut atom = String::from(c);
                while let Some(&(_, c)) = chars.peek() {
                    if matches!(c, ' ' | '\t' | '(' | ')' | '"' | '{') {
                        break;
                    }
                    atom.push(c);
                    chars.next();
                }
                tokens.push(Token::Atom(atom));
            }
        }
    }
    Ok(None)
}

/// Réponse finale (`OK`, `NO`, `BYE`) ; `None` pour une ligne de données.
fn final_reply(tokens: &[Token]) -> Option<Reply> {
    let Some(Token::Atom(status)) = tokens.first() else { return None };
    let ok = match status.to_ascii_uppercase().as_str() {
        "OK" => true,
        "NO" | "BYE" => false,
        _ => return None,
    };
    let text = tokens.iter().rev().find_map(|t| if let Token::Str(s) = t { Some(s.clone()) } else { None }).unwrap_or_default();
    Some(Reply { ok, text })
}

// ---------------------------------------------------------------- connexion

/// Service d'absence indisponible pour ce compte (raison à afficher), ou erreur.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Problem {
    /// Pas de `ManageSieve` utilisable : la fonction est masquée.
    Unavailable(String),
    Failed(String),
}

/// Session authentifiée sur le service `ManageSieve` du serveur IMAP du compte.
///
/// # Errors
///
/// [`Problem::Unavailable`] : compte `OAuth2`, Proton Mail Bridge, service
/// injoignable, sans `STARTTLS`, sans `vacation` ou sans `PLAIN` ;
/// [`Problem::Failed`] : refus du mot de passe, connexion coupée.
pub(crate) fn connect(cfg: &AccountConfig, steps: &mut Steps) -> Result<Session<Box<dyn Stream>>, Problem> {
    let host = cfg.imap.host.trim();
    if cfg.imap.auth == AuthMethod::OAuth2 || transport::is_loopback(host) || host.is_empty() {
        return Err(Problem::Unavailable(tr!("Ce compte ne propose pas de réponse d'absence par Sieve.").into()));
    }
    let unavailable = || Problem::Unavailable(tr!("Le serveur {host} ne propose pas de réponse d'absence (ManageSieve).", host = host));
    if known_without_sieve(host) {
        steps.mark("déjà constaté depuis le lancement");
        return Err(unavailable());
    }
    let raw = transport::tcp_within(host, PORT, CONNECT_TIMEOUT);
    steps.mark(match raw.as_ref().ok().and_then(|r| r.peer_addr().ok()) {
        Some(addr) if addr.is_ipv6() => "connexion (IPv6)",
        Some(_) => "connexion (IPv4)",
        None => "connexion (échouée)",
    });
    let raw = raw.map_err(|_| {
        note_without_sieve(host);
        unavailable()
    })?;
    let opened = Session::open(raw);
    steps.mark("accueil");
    let (mut plain, caps) = opened.map_err(|_| {
        note_without_sieve(host);
        unavailable()
    })?;
    if !caps.starttls {
        return Err(Problem::Unavailable(tr!(
            "Le service d'absence de {host} ne propose pas de connexion chiffrée (STARTTLS) : le mot de passe n'y est pas envoyé.",
            host = host
        )));
    }
    plain.starttls().map_err(Problem::Failed)?;
    let tls = transport::tls_stream(host, plain.into_inner()).map_err(Problem::Failed)?;
    let boxed: Box<dyn Stream> = Box::new(tls);
    let (mut session, caps) = Session::open(boxed).map_err(Problem::Failed)?;
    steps.mark("STARTTLS et chiffrement");
    if !caps.sieve.iter().any(|e| e == "vacation") {
        return Err(Problem::Unavailable(tr!("Le serveur {host} ne propose pas l'extension « vacation » de Sieve.", host = host)));
    }
    if !caps.sasl.iter().any(|m| m == "PLAIN") {
        return Err(Problem::Unavailable(tr!(
            "Le service d'absence de {host} n'accepte pas l'identification par mot de passe.",
            host = host
        )));
    }
    let password = transport::password(&cfg.imap).map_err(Problem::Failed)?;
    steps.mark("mot de passe");
    session.authenticate_plain(cfg.imap.username.trim(), &password).map_err(Problem::Failed)?;
    steps.mark("identification");
    Ok(session)
}

/// Durée de chaque étape d'un échange avec le service d'absence (lot AL1,
/// constat de Fabrice du 13 décembre 2026 : « Lecture sur le serveur… »
/// long à l'ouverture de Paramètres › Absence). Journal détaillé seulement :
/// des durées et des noms d'étapes, jamais d'identifiant ni de mot de passe.
#[derive(Debug)]
pub(crate) struct Steps {
    started: std::time::Instant,
    last: std::time::Instant,
    parts: Vec<(&'static str, u128)>,
}

impl Default for Steps {
    fn default() -> Self {
        Self::new()
    }
}

impl Steps {
    pub(crate) fn new() -> Self {
        let now = std::time::Instant::now();
        Self { started: now, last: now, parts: Vec::new() }
    }

    /// Fin de l'étape `name` : sa durée depuis la précédente.
    fn mark(&mut self, name: &'static str) {
        let now = std::time::Instant::now();
        self.parts.push((name, now.duration_since(self.last).as_millis()));
        self.last = now;
    }

    /// Ligne du journal détaillé : `what` (« lue », « indisponible »…), durée
    /// totale et durée de chaque étape franchie.
    fn report(&self, account: &str, host: &str, what: &str) {
        let parts = self.parts.iter().map(|(name, ms)| format!("{name} {ms} ms")).collect::<Vec<_>>().join(", ");
        crate::diag::detail(&format_args!("absence de {account} ({host}) : {what} en {} ms ({parts})", self.started.elapsed().as_millis()));
    }
}

// ---------------------------------------------------------------- lecture et écriture

/// État de l'absence d'un compte, tel que l'interface le reçoit.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AbsenceState {
    /// Fonction proposée pour ce compte ; sinon `reason` dit pourquoi.
    pub available: bool,
    pub reason: String,
    pub absence: Absence,
    /// Script de Librix Mail actif sur le serveur.
    pub active: bool,
    /// Autre script actif (Librix Mail n'y touche pas sans accord).
    pub other_active: String,
    /// Qui répond aux messages pendant l'absence.
    pub responder: Responder,
    /// Réponses déjà parties pendant l'absence répondue par Librix Mail.
    pub replied: Vec<crate::auto_reply::Replied>,
}

/// Qui répond pendant l'absence d'un compte.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Responder {
    /// Le serveur, par un script Sieve (lot AB).
    #[default]
    Sieve,
    /// Outlook.com, réglé par l'API du service (lot AB2) : ni objet ni délai,
    /// le service répond une fois à chaque expéditeur.
    Api,
    /// Librix Mail lui-même, tant qu'il est ouvert (lot AC) : le serveur n'a
    /// pas de répondeur utilisable, `reason` dit pourquoi.
    App,
}

/// Que faire si un autre script est actif quand l'absence est mise en route.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Mode {
    /// Rien sans accord : l'état rendu nomme l'autre script.
    Ask,
    /// Prendre sa place (il est gardé, et réactivé à la fin de l'absence).
    TakeOver,
    /// Déposer le script sans l'activer : l'utilisateur l'inclut dans le sien.
    StoreOnly,
}

/// Ce que contient le serveur : réglages de Librix Mail, son script actif ou
/// non, autre script actif.
fn read_state<S: Read + Write>(s: &mut Session<S>) -> Result<AbsenceState, String> {
    let scripts = s.list_scripts()?;
    let ours = scripts.iter().find(|(n, _)| n == SCRIPT_NAME);
    let absence = match ours {
        Some(_) => settings_of(&s.get_script(SCRIPT_NAME)?).unwrap_or_default(),
        None => Absence { days: 7, ..Absence::default() },
    };
    Ok(AbsenceState {
        available: true,
        reason: String::new(),
        absence,
        active: ours.is_some_and(|(_, active)| *active),
        other_active: scripts.iter().find(|(n, active)| *active && n != SCRIPT_NAME).map_or_default(|(n, _)| n.clone()),
        ..AbsenceState::default()
    })
}

/// État de l'absence du compte ; indisponible si le serveur n'en propose pas.
///
/// # Errors
///
/// Refus du mot de passe, connexion coupée, réponse illisible.
pub(crate) fn get(cfg: &AccountConfig) -> Result<AbsenceState, String> {
    let mut steps = Steps::new();
    let host = cfg.imap.host.trim();
    let mut s = match connect(cfg, &mut steps) {
        Ok(s) => s,
        Err(Problem::Unavailable(reason)) => {
            steps.report(&cfg.id, host, "indisponible");
            return Ok(AbsenceState { reason, ..AbsenceState::default() });
        }
        Err(Problem::Failed(e)) => {
            steps.report(&cfg.id, host, "échec");
            return Err(e);
        }
    };
    let state = read_state(&mut s);
    steps.mark("lecture des scripts");
    s.logout();
    steps.report(&cfg.id, host, if state.is_ok() { "lue" } else { "échec de lecture" });
    state
}

/// Applique l'absence `wanted` sur une session ouverte (voir [`set`]).
pub(crate) fn apply<S: Read + Write>(
    s: &mut Session<S>,
    wanted: Absence,
    mode: Mode,
    own: &[String],
    contacts: &[String],
) -> Result<AbsenceState, String> {
    let before = read_state(s)?;
    let mut wanted = checked(wanted)?;
    wanted.previous.clone_from(&before.absence.previous);
    if wanted.enabled {
        let other = before.other_active.clone();
        // Activé s'il n'y a pas d'autre script actif, ou s'il prend sa place.
        let activate = other.is_empty() || mode == Mode::TakeOver;
        if !other.is_empty() {
            match mode {
                Mode::Ask => return Ok(before),
                Mode::TakeOver => wanted.previous = other,
                Mode::StoreOnly => {}
            }
        }
        let text = script(&wanted, own, contacts, &zone_on(&wanted.start));
        s.put_script(SCRIPT_NAME, &text)?;
        if activate {
            s.set_active(SCRIPT_NAME)?;
        }
    } else {
        let previous = std::mem::take(&mut wanted.previous);
        s.put_script(SCRIPT_NAME, &script(&wanted, own, contacts, ""))?;
        if before.active {
            // Le script d'avant reprend sa place s'il existe encore ; sinon, plus aucun.
            let back = !previous.is_empty() && s.list_scripts()?.iter().any(|(n, _)| *n == previous);
            s.set_active(if back { &previous } else { "" })?;
        }
    }
    read_state(s)
}

/// Met en route, modifie ou arrête l'absence du compte. Un autre script actif
/// n'est jamais touché sans `mode` explicite : avec [`Mode::Ask`], l'état
/// rendu le nomme et rien n'est écrit.
///
/// # Errors
///
/// [`Problem::Unavailable`] : le serveur n'a pas de répondeur (Librix Mail
/// répond alors lui-même, lot AC) ; [`Problem::Failed`] : refus du serveur
/// (script refusé, mot de passe), réglages invalides.
pub(crate) fn set(cfg: &AccountConfig, wanted: Absence, mode: Mode, contacts: &[String]) -> Result<AbsenceState, Problem> {
    let mut steps = Steps::new();
    let host = cfg.imap.host.trim();
    let mut s = match connect(cfg, &mut steps) {
        Ok(s) => s,
        Err(e) => {
            steps.report(&cfg.id, host, "écriture impossible");
            return Err(e);
        }
    };
    let own = [cfg.email.clone()];
    let state = apply(&mut s, wanted, mode, &own, contacts);
    steps.mark("écriture du script");
    s.logout();
    steps.report(&cfg.id, host, if state.is_ok() { "écrite" } else { "échec d'écriture" });
    state.map_err(Problem::Failed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// Serveur joué : réponses toutes prêtes, commandes reçues gardées.
    struct Played {
        input: Cursor<Vec<u8>>,
        sent: Vec<u8>,
    }

    impl Read for Played {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            self.input.read(buf)
        }
    }

    impl Write for Played {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.sent.extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn played(server: &str) -> Played {
        Played { input: Cursor::new(server.as_bytes().to_vec()), sent: Vec::new() }
    }

    const GREETING: &str = "\"IMPLEMENTATION\" \"Dovecot Pigeonhole\"\r\n\"SIEVE\" \"fileinto vacation date relational\"\r\n\
                            \"SASL\" \"PLAIN LOGIN\"\r\n\"STARTTLS\"\r\n\"VERSION\" \"1.0\"\r\nOK \"Prêt.\"\r\n";

    fn absence() -> Absence {
        Absence {
            enabled: true,
            subject: "Absent \"jusqu'au\" 5".into(),
            message: "Bonjour,\n.Je suis absent.\n\nCordialement".into(),
            start: "2026-12-20".into(),
            end: "2027-01-05".into(),
            contacts_only: false,
            days: 7,
            previous: String::new(),
        }
    }

    #[test]
    fn rc3_serveur_sans_service_d_absence_retenu() {
        assert!(!known_without_sieve("rc3-mail.exemple.test"));
        note_without_sieve("RC3-Mail.Exemple.test");
        assert!(known_without_sieve("rc3-mail.exemple.test"), "nom de serveur sans casse");
        assert!(!known_without_sieve("rc3-autre.exemple.test"), "les autres serveurs sont essayés");
    }

    #[test]
    fn ab_capacites_lues() {
        let (_, caps) = Session::open(played(GREETING)).unwrap();
        assert!(caps.starttls);
        assert_eq!(caps.sieve, ["fileinto", "vacation", "date", "relational"]);
        assert_eq!(caps.sasl, ["PLAIN", "LOGIN"]);
        assert!(Session::open(played("NO \"Trop de connexions\"\r\n")).is_err());
        assert!(Session::open(played("\"SIEVE\" \"vacation\"\r\n")).is_err(), "connexion coupée avant OK");
    }

    #[test]
    fn ab_script_avec_dates_et_texte_protege() {
        let a = checked(absence()).unwrap();
        let text = script(&a, &["Moi@Example.com".into()], &[], "+0100");
        assert!(text.starts_with("# Réponse automatique d'absence"));
        assert!(text.contains("require [\"vacation\", \"date\", \"relational\"];\r\n"));
        assert!(text.contains(
            "if allof (currentdate :zone \"+0100\" :value \"ge\" \"date\" \"2026-12-20\", \
             currentdate :zone \"+0100\" :value \"le\" \"date\" \"2027-01-05\") {\r\n"
        ));
        assert!(
            text.contains("vacation :days 7 :subject \"Absent \\\"jusqu'au\\\" 5\" :addresses [\"moi@example.com\"] text:\r\n"),
            "{text}"
        );
        assert!(text.contains("Bonjour,\r\n..Je suis absent.\r\n\r\nCordialement\r\n.\r\n;\r\n}\r\n"), "point doublé : {text}");
        assert_eq!(settings_of(&text), Some(a), "réglages relus");
    }

    #[test]
    fn ab_script_sans_dates_aux_seuls_contacts() {
        let a = Absence { start: String::new(), end: String::new(), contacts_only: true, days: 90, ..absence() };
        let a = checked(a).unwrap();
        assert_eq!(a.days, 30, "délai borné");
        let contacts = ["b@x.fr".to_string(), "A@x.fr".into(), "a@x.fr".into(), "pas une adresse".into(), "x\"@y.fr".into()];
        let text = script(&a, &[], &contacts, "");
        assert!(text.contains("require [\"vacation\"];\r\n"));
        assert!(text.contains("if allof (address :is :all \"from\" [\"a@x.fr\", \"b@x.fr\"]) {"), "{text}");
        assert!(!text.contains(":addresses"));
        // Carnet vide : personne, plutôt que tout le monde.
        assert!(script(&a, &[], &[], "").contains("aucun-contact@librixmail.invalid"));
        // Arrêtée : seulement les réglages.
        let off = Absence { enabled: false, ..a };
        let text = script(&off, &[], &contacts, "");
        assert!(!text.contains("vacation :days"));
        assert_eq!(settings_of(&text).map(|s| s.enabled), Some(false));
    }

    #[test]
    fn ab_reglages_verifies() {
        assert!(checked(Absence { message: "  ".into(), ..absence() }).is_err(), "message vide");
        assert!(checked(Absence { start: "2026-13-01".into(), ..absence() }).is_err());
        assert!(checked(Absence { start: "2027-01-06".into(), ..absence() }).is_err(), "fin avant le début");
        assert!(checked(Absence { message: "x".repeat(MAX_MESSAGE + 1), ..absence() }).is_err());
        let a = checked(Absence { subject: "Absent\r\nBcc: x@y.z".into(), days: 0, enabled: false, message: String::new(), ..absence() })
            .unwrap();
        assert_eq!((a.subject.as_str(), a.days), ("AbsentBcc: x@y.z", 1), "objet sur une ligne, délai d'au moins un jour");
        assert_eq!(settings_of("require \"fileinto\";\r\n"), None, "script d'un autre logiciel");
    }

    #[test]
    fn ab_fuseau_au_format_sieve() {
        let zone = zone_on("2026-07-14");
        assert!(zone.len() == 5 && (zone.starts_with('+') || zone.starts_with('-')), "{zone}");
        assert_eq!(zone_on("").len(), 5);
    }

    #[test]
    fn ab_reponses_et_litteraux() {
        let mut tokens = Vec::new();
        assert_eq!(tokenize("\"a \\\"b\\\"\" ACTIVE (WARNINGS) {12+}", &mut tokens).unwrap(), Some(12));
        assert_eq!(
            tokens,
            [Token::Str("a \"b\"".into()), Token::Atom("ACTIVE".into()), Token::Open, Token::Atom("WARNINGS".into()), Token::Close]
        );
        assert!(tokenize("\"non fermé", &mut Vec::new()).is_err());
        assert_eq!(
            final_reply(&[Token::Atom("no".into()), Token::Str("Script refusé".into())]),
            Some(Reply { ok: false, text: "Script refusé".into() })
        );
        assert_eq!(final_reply(&[Token::Str("OK".into())]), None, "un nom de script n'est pas une réponse");
    }

    #[test]
    fn ab_scripts_listes_et_relus() {
        let ours = "# librixmail-settings: {}\r\n";
        let server =
            format!("{GREETING}\"vacances\" ACTIVE\r\n\"librixmail\"\r\n{{5}}\r\nautre\r\nOK\r\n{{{}}}\r\n{ours}\r\nOK\r\n", ours.len());
        let (mut s, _) = Session::open(played(&server)).unwrap();
        assert_eq!(s.list_scripts().unwrap(), [("vacances".into(), true), ("librixmail".into(), false), ("autre".into(), false)]);
        assert_eq!(s.get_script(SCRIPT_NAME).unwrap(), "# librixmail-settings: {}\r\n");
        let sent = String::from_utf8(s.into_inner().sent).unwrap();
        assert_eq!(sent, "LISTSCRIPTS\r\nGETSCRIPT \"librixmail\"\r\n");
    }

    /// Serveur avec un autre script actif : rien sans accord, puis prise de sa
    /// place, puis retour du script d'avant à la fin de l'absence.
    #[test]
    fn ab_autre_script_respecte() {
        let list_other = "\"vacances\" ACTIVE\r\nOK\r\n";
        // Mode::Ask : liste, rien d'écrit.
        let (mut s, _) = Session::open(played(&format!("{GREETING}{list_other}"))).unwrap();
        let state = apply(&mut s, absence(), Mode::Ask, &[], &[]).unwrap();
        assert_eq!(state.other_active, "vacances");
        assert_eq!(String::from_utf8(s.into_inner().sent).unwrap(), "LISTSCRIPTS\r\n", "rien d'écrit sans accord");

        // Mode::TakeOver : dépôt, activation, puis état relu.
        let after = "\"vacances\"\r\n\"librixmail\" ACTIVE\r\nOK\r\n";
        let ours = script(&Absence { previous: "vacances".into(), ..checked(absence()).unwrap() }, &[], &[], "+0100");
        let server = format!("{GREETING}{list_other}OK\r\nOK\r\n{after}{{{}}}\r\n{ours}\r\nOK\r\n", ours.len());
        let (mut s, _) = Session::open(played(&server)).unwrap();
        let state = apply(&mut s, absence(), Mode::TakeOver, &[], &[]).unwrap();
        assert!(state.active && state.other_active.is_empty());
        assert_eq!(state.absence.previous, "vacances", "script d'avant noté");
        let sent = String::from_utf8(s.into_inner().sent).unwrap();
        assert!(sent.contains("PUTSCRIPT \"librixmail\" {"), "{sent}");
        assert!(sent.contains("SETACTIVE \"librixmail\"\r\n"));
        assert!(!sent.contains("DELETESCRIPT"), "l'autre script n'est jamais supprimé");

        // Arrêt : le script d'avant reprend sa place.
        let list_ours = format!("\"vacances\"\r\n\"librixmail\" ACTIVE\r\nOK\r\n{{{}}}\r\n{ours}\r\nOK\r\n", ours.len());
        let back = "\"vacances\" ACTIVE\r\n\"librixmail\"\r\nOK\r\n";
        let off = script(&Absence { enabled: false, ..checked(absence()).unwrap() }, &[], &[], "");
        let server = format!(
            "{GREETING}{list_ours}OK\r\n\"vacances\"\r\n\"librixmail\" ACTIVE\r\nOK\r\nOK\r\n{back}{{{}}}\r\n{off}\r\nOK\r\n",
            off.len()
        );
        let (mut s, _) = Session::open(played(&server)).unwrap();
        let state = apply(&mut s, Absence { enabled: false, ..absence() }, Mode::Ask, &[], &[]).unwrap();
        assert!(!state.active);
        assert_eq!(state.other_active, "vacances", "réactivé");
        assert!(String::from_utf8(s.into_inner().sent).unwrap().contains("SETACTIVE \"vacances\"\r\n"));
    }
}
