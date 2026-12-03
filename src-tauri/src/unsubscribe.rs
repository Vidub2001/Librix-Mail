//! Désabonnement des listes et des lettres d'information (lot DS).
//!
//! Lu dans l'en-tête `List-Unsubscribe` (RFC 2369) d'un message **authentifié**
//! par le serveur de réception (`authres::authenticated` : `dmarc=pass` ou
//! `dkim=pass` aligné) ; rien n'est proposé pour un expéditeur non vérifié.
//! Trois façons, dans cet ordre :
//!
//! - **en un clic** (RFC 8058, `List-Unsubscribe-Post: List-Unsubscribe=One-Click`) :
//!   un `POST` vers l'adresse `https`, sans cookie ni identifiant, vers une
//!   adresse publique seulement, sans suivre de redirection ([`one_click`]) ;
//! - **par courrier** : le message de désabonnement d'une adresse `mailto:`,
//!   envoyé depuis le compte qui a reçu la lettre ([`mail_draft`]) ;
//! - **par lien** : l'adresse `https` ouverte dans le navigateur.
//!
//! Les deux dernières façons sont confirmées par l'utilisateur dans
//! l'interface ; aucune ne part sans son clic.

use mail_core::compose::{self, Draft};

/// Mot-clé posé sur un message dont la liste est quittée : le bouton n'est
/// plus proposé (caché des étiquettes, préfixe `$Librix`).
pub(crate) const KEYWORD: &str = "$LibrixUnsubscribed";

/// Longueur d'une adresse de désabonnement, au plus.
const MAX_URI: usize = 2048;

/// Objet et corps repris d'une adresse `mailto:`, au plus (en caractères).
const MAX_SUBJECT: usize = 200;
const MAX_BODY: usize = 2000;

/// Corps du `POST` en un clic (RFC 8058 §3.1).
const ONE_CLICK_BODY: &[u8] = b"List-Unsubscribe=One-Click";

/// Façon de se désabonner proposée par un message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Way {
    /// `POST` en un clic (RFC 8058).
    OneClick,
    /// Message envoyé à une adresse `mailto:`.
    Mail,
    /// Page ouverte dans le navigateur.
    Link,
}

impl Way {
    /// Nom gardé dans le cache et lu par l'interface.
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Way::OneClick => "one-click",
            Way::Mail => "mail",
            Way::Link => "link",
        }
    }

    /// Inverse d'[`Way::as_str`].
    pub(crate) fn parse(name: &str) -> Option<Self> {
        match name {
            "one-click" => Some(Way::OneClick),
            "mail" => Some(Way::Mail),
            "link" => Some(Way::Link),
            _ => None,
        }
    }
}

/// `uri` commence-t-il par le schéma `scheme` (casse indifférente) ?
fn has_scheme(uri: &str, scheme: &str) -> bool {
    uri.get(..scheme.len()).is_some_and(|start| start.eq_ignore_ascii_case(scheme))
}

/// Les adresses de `List-Unsubscribe` : `<…>` séparées par des virgules, blancs
/// retirés (un en-tête replié peut couper une adresse) ; une adresse
/// démesurée ou avec un caractère de contrôle est écartée.
fn uris(value: &str) -> Vec<String> {
    value
        .split(',')
        .filter_map(|part| {
            let inner = part.trim().strip_prefix('<')?.strip_suffix('>')?;
            let uri: String = inner.split_whitespace().collect();
            (!uri.is_empty() && uri.len() <= MAX_URI && !uri.chars().any(char::is_control)).then_some(uri)
        })
        .collect()
}

/// Désabonnement proposé par le message `raw` : la façon et son adresse, ou
/// `None` (pas d'en-tête, expéditeur non authentifié, adresse inutilisable).
pub(crate) fn offer(raw: &[u8]) -> Option<(Way, String)> {
    let value = compose::header_value(raw, "List-Unsubscribe")?;
    if !crate::authres::authenticated(raw) {
        return None;
    }
    let uris = uris(&value);
    let https = uris.iter().find(|u| has_scheme(u, "https://"));
    let mailto = uris.iter().find(|u| has_scheme(u, "mailto:") && parse_mailto(u).is_some());
    let one_click =
        compose::header_value(raw, "List-Unsubscribe-Post").is_some_and(|v| v.trim().eq_ignore_ascii_case("List-Unsubscribe=One-Click"));
    match (one_click, https, mailto) {
        (true, Some(url), _) => Some((Way::OneClick, url.clone())),
        (_, _, Some(address)) => Some((Way::Mail, address.clone())),
        (_, Some(url), None) => Some((Way::Link, url.clone())),
        _ => None,
    }
}

/// Décodage des `%XX` d'une adresse `mailto:` (RFC 6068) : `+` reste `+`.
fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while let Some(&b) = bytes.get(i) {
        let hex = bytes.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        if let (b'%', Some(value)) = (b, hex) {
            out.push(value);
            i += 3;
        } else {
            out.push(b);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `text` sans caractère de contrôle, coupé à `max` caractères.
fn clean(text: &str, max: usize) -> String {
    text.chars().filter(|c| !c.is_control() || *c == '\n').take(max).collect::<String>().trim().to_string()
}

/// Une adresse `mailto:` lue : un seul destinataire, objet et corps.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Mailto {
    pub(crate) to: String,
    pub(crate) subject: String,
    pub(crate) body: String,
}

/// Lit une adresse `mailto:` (RFC 6068) ; `None` sans un destinataire unique et
/// sans caractère qui sortirait d'un en-tête.
pub(crate) fn parse_mailto(uri: &str) -> Option<Mailto> {
    if !has_scheme(uri, "mailto:") {
        return None;
    }
    let rest = uri.get("mailto:".len()..)?;
    let (address, query) = rest.split_once('?').unwrap_or((rest, ""));
    let to = percent_decode(address).trim().to_string();
    let valid = to.contains('@') && !to.chars().any(|c| c.is_whitespace() || c.is_control() || matches!(c, '<' | '>' | ',' | ';' | '"'));
    if !valid {
        return None;
    }
    let (mut subject, mut body) = (String::new(), String::new());
    for pair in query.split('&') {
        let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
        match name.to_ascii_lowercase().as_str() {
            "subject" => subject = clean(&percent_decode(value).replace(['\r', '\n'], " "), MAX_SUBJECT),
            "body" => body = clean(&percent_decode(value), MAX_BODY),
            _ => {}
        }
    }
    Some(Mailto { to, subject, body })
}

/// Le message de désabonnement d'une adresse `mailto:`, à envoyer depuis le
/// compte qui a reçu la lettre (son expéditeur est rempli à l'envoi).
///
/// # Errors
///
/// Adresse illisible.
pub(crate) fn mail_draft(uri: &str) -> Result<Draft, String> {
    let mailto = parse_mailto(uri).ok_or_else(|| tr!("Adresse de désabonnement illisible.").to_string())?;
    let subject = if mailto.subject.is_empty() { "unsubscribe".to_string() } else { mailto.subject };
    let body = if mailto.body.is_empty() { "unsubscribe".to_string() } else { mailto.body };
    Ok(Draft {
        to: vec![mailto.to],
        subject,
        html: format!("<p>{}</p>", crate::xml::escape(&body).replace('\n', "<br>")),
        ..Draft::default()
    })
}

/// Désabonnement en un clic (RFC 8058) : `POST` de `List-Unsubscribe=One-Click`
/// vers `url`. Réponse 2xx ou 3xx : demande prise en compte.
///
/// # Errors
///
/// Adresse refusée (pas `https`, réseau local), serveur injoignable, ou
/// réponse d'erreur du site de la liste.
pub(crate) fn one_click(url: &str) -> Result<(), String> {
    if !has_scheme(url, "https://") {
        return Err(tr!("adresse non prise en charge").into());
    }
    let status = crate::http::post_public(url, ONE_CLICK_BODY, "application/x-www-form-urlencoded")?;
    if (200..400).contains(&status) {
        Ok(())
    } else {
        Err(tr!("Le site de la liste a refusé le désabonnement (code {status}).", status = status))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIGNED: &str = "Authentication-Results: mx.moi.fr; dkim=pass header.d=lettre.example; dmarc=pass header.from=lettre.example\r\n";

    fn mail(extra: &str) -> Vec<u8> {
        format!("{SIGNED}From: infos@lettre.example\r\n{extra}Subject: Nouvelles\r\n\r\ncorps\r\n").into_bytes()
    }

    #[test]
    fn ds_facons_dans_l_ordre() {
        let both = "List-Unsubscribe: <mailto:sortir@lettre.example?subject=stop>, <https://lettre.example/u/42>\r\n";
        let post = "List-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n";
        assert_eq!(offer(&mail(&format!("{both}{post}"))), Some((Way::OneClick, "https://lettre.example/u/42".into())));
        assert_eq!(
            offer(&mail(both)),
            Some((Way::Mail, "mailto:sortir@lettre.example?subject=stop".into())),
            "sans un clic : par courrier"
        );
        let link = "List-Unsubscribe: <https://lettre.example/u/42>\r\n";
        assert_eq!(offer(&mail(link)), Some((Way::Link, "https://lettre.example/u/42".into())));
        // Un clic annoncé, mais sans adresse https : par courrier.
        let mailto_only = "List-Unsubscribe: <mailto:sortir@lettre.example>\r\n";
        assert_eq!(offer(&mail(&format!("{mailto_only}{post}"))).map(|o| o.0), Some(Way::Mail));
        assert_eq!(offer(&mail("")), None, "pas d'en-tête");
        assert_eq!(offer(&mail("List-Unsubscribe: <http://lettre.example/u>\r\n")), None, "http seul : rien");
        assert_eq!(offer(&mail("List-Unsubscribe: https://lettre.example/u\r\n")), None, "sans chevrons");
    }

    #[test]
    fn ds_expediteur_non_authentifie() {
        let raw = b"From: infos@lettre.example\r\nList-Unsubscribe: <https://lettre.example/u/42>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n\r\ncorps\r\n";
        assert_eq!(offer(raw), None, "rien sans authentification");
    }

    #[test]
    fn ds_adresse_repliee_et_controles() {
        let folded = "List-Unsubscribe: <https://lettre.example/u/\r\n 42>\r\n";
        assert_eq!(offer(&mail(folded)), Some((Way::Link, "https://lettre.example/u/42".into())), "adresse coupée par un repli");
        let long = format!("List-Unsubscribe: <https://lettre.example/{}>\r\n", "a".repeat(MAX_URI));
        assert_eq!(offer(&mail(&long)), None, "adresse démesurée");
    }

    #[test]
    fn ds_adresse_mailto() {
        let m = parse_mailto("mailto:sortir%2Bliste@lettre.example?Subject=Stop%20please&body=Merci%0Acordialement&cc=x@y.fr").unwrap();
        assert_eq!(
            m,
            Mailto { to: "sortir+liste@lettre.example".into(), subject: "Stop please".into(), body: "Merci\ncordialement".into() }
        );
        assert!(parse_mailto("mailto:a@x.fr,b@y.fr").is_none(), "un seul destinataire");
        assert!(parse_mailto("mailto:a@x.fr%0D%0ABcc:z@y.fr").is_none(), "pas d'en-tête glissé");
        assert!(parse_mailto("mailto:pas-une-adresse").is_none());
        assert!(parse_mailto("https://x.fr").is_none());
        let injected = parse_mailto("mailto:a@x.fr?subject=Stop%0D%0ABcc:%20z@y.fr").unwrap();
        assert!(!injected.subject.contains(['\r', '\n']), "objet sur une ligne : {:?}", injected.subject);
        let draft = mail_draft("mailto:a@x.fr").unwrap();
        assert_eq!((draft.to, draft.subject.as_str()), (vec!["a@x.fr".to_string()], "unsubscribe"));
    }

    #[test]
    fn ds_un_clic_https_seulement() {
        assert!(one_click("http://lettre.example/u").is_err());
        assert!(one_click("mailto:a@x.fr").is_err());
    }

    #[test]
    fn ds_noms_des_facons() {
        for way in [Way::OneClick, Way::Mail, Way::Link] {
            assert_eq!(Way::parse(way.as_str()), Some(way));
        }
        assert_eq!(Way::parse(""), None);
    }
}
