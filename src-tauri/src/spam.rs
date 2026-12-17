//! Filtre des indésirables (lots SP2, SP3) : filtre statistique entièrement
//! local, appris des seuls signalements de l'utilisateur, dans les deux sens.
//! Pas d'IA, aucune requête vers un tiers : le modèle (nombre de messages
//! indésirables et légitimes où chaque jeton paraît) est dans le cache
//! chiffré.
//!
//! Jetons d'un message : mots de l'objet et du texte, adresse et domaine de
//! l'expéditeur, verdict d'authentification du serveur de réception. Score :
//! combinaison du χ² de Robinson et Fisher (celle de `SpamBayes`), de 0
//! (légitime) à 1 (indésirable).

use std::collections::BTreeSet;

/// Jetons gardés au plus par message : un long message ne pèse pas plus
/// qu'un court, et le modèle reste borné.
pub(crate) const MAX_TOKENS_PER_MESSAGE: usize = 300;

/// Longueur d'un mot retenu, en caractères : les plus courts ne disent rien,
/// les plus longs sont des adresses ou du code.
const WORD_LEN: std::ops::RangeInclusive<usize> = 3..=24;

/// Signalements nécessaires dans chaque sens avant le tri automatique
/// (décision de Fabrice, 17 décembre 2026).
pub(crate) const MIN_EACH_WAY: u32 = 20;

/// Mot-clé d'un message indésirable (RFC 5788), posé au signalement.
pub(crate) const JUNK_KEYWORD: &str = "$Junk";
/// Mot-clé d'un message signalé comme légitime (RFC 5788).
pub(crate) const NOT_JUNK_KEYWORD: &str = "$NotJunk";
/// Mot-clé d'un message classé par le tri automatique (lot SP3) : le
/// bandeau « Classé indésirable par Librix Mail » le lit.
pub(crate) const AUTO_KEYWORD: &str = "$LibrixJunk";

/// Ce qu'on sait d'un message pour le filtre.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct MessageText<'a> {
    pub subject: &'a str,
    pub from_email: &'a str,
    /// Texte du message (corps mis en texte, ou à défaut son aperçu).
    pub text: &'a str,
    /// Verdict d'authentification du serveur de réception (`authres`), vide s'il n'y en a pas.
    pub sender_check: &'a str,
}

/// Mots d'un texte, en minuscules, d'une longueur raisonnable.
fn words(text: &str) -> impl Iterator<Item = String> + '_ {
    text.split(|c: char| !c.is_alphanumeric() && c != '\'' && c != '’')
        .map(|w| w.trim_matches(|c| c == '\'' || c == '’'))
        .filter(|w| WORD_LEN.contains(&w.chars().count()))
        .filter(|w| !w.chars().all(|c| c.is_ascii_digit()))
        .map(str::to_lowercase)
}

/// Jetons d'un message, sans doublon, bornés à [`MAX_TOKENS_PER_MESSAGE`] :
/// expéditeur et verdict d'abord, puis l'objet, puis le texte.
#[must_use]
pub(crate) fn tokens(m: &MessageText<'_>) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    let mut push = |token: String| {
        if out.len() < MAX_TOKENS_PER_MESSAGE && seen.insert(token.clone()) {
            out.push(token);
        }
    };
    let email = m.from_email.trim().to_lowercase();
    if let Some((_, domain)) = email.rsplit_once('@') {
        push(format!("from:{email}"));
        push(format!("domain:{domain}"));
    }
    if !m.sender_check.trim().is_empty() {
        push(format!("check:{}", m.sender_check.trim().to_lowercase()));
    }
    for word in words(m.subject) {
        push(format!("subject:{word}"));
    }
    for word in words(m.text) {
        push(word);
    }
    out
}

/// Jetons d'un message en cache : son corps mis en texte s'il est là, sinon
/// son aperçu.
#[must_use]
pub(crate) fn tokens_of(source: &crate::cache::SpamSource) -> Vec<String> {
    let body = source.html.as_deref().map(mail_core::compose::html_to_text);
    tokens(&MessageText {
        subject: &source.subject,
        from_email: &source.from_email,
        text: body.as_deref().unwrap_or(&source.preview),
        sender_check: &source.sender_check,
    })
}

/// Compte d'un jeton dans le modèle : messages indésirables et légitimes où il paraît.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct TokenCount {
    pub spam: u32,
    pub ham: u32,
}

/// Jetons retenus au plus pour un score : les plus parlants.
const MAX_CLUES: usize = 150;

/// Écart minimal à 0,5 pour qu'un jeton compte.
const MIN_STRENGTH: f64 = 0.1;

/// Probabilité d'un jeton (Robinson) : sa fréquence dans les indésirables
/// et les légitimes, tirée vers 0,5 tant qu'il a été peu vu.
fn token_probability(count: TokenCount, spam_total: u32, ham_total: u32) -> Option<f64> {
    /// Poids de l'a priori (0,5) : un jeton vu une seule fois ne décide rien seul.
    const PRIOR_WEIGHT: f64 = 1.0;
    const PRIOR: f64 = 0.5;
    if spam_total == 0 || ham_total == 0 || count.spam + count.ham == 0 {
        return None;
    }
    let spam_ratio = f64::from(count.spam) / f64::from(spam_total);
    let ham_ratio = f64::from(count.ham) / f64::from(ham_total);
    let p = spam_ratio / (spam_ratio + ham_ratio);
    let n = f64::from(count.spam + count.ham);
    Some((PRIOR_WEIGHT * PRIOR + n * p) / (PRIOR_WEIGHT + n))
}

/// Probabilité qu'un χ² à `freedom` degrés (pair) dépasse `chi`.
fn chi2_q(chi: f64, freedom: usize) -> f64 {
    let m = chi / 2.0;
    let mut term = (-m).exp();
    let mut sum = term;
    let mut i = 0.0_f64;
    for _ in 1..freedom / 2 {
        i += 1.0;
        term *= m / i;
        sum += term;
    }
    sum.min(1.0)
}

/// Score d'un message, de 0 (légitime) à 1 (indésirable), à partir du compte
/// de chacun de ses jetons dans le modèle ; 0,5 s'il ne sait rien.
#[must_use]
pub(crate) fn score(counts: &[TokenCount], spam_total: u32, ham_total: u32) -> f64 {
    let mut clues: Vec<f64> =
        counts.iter().filter_map(|c| token_probability(*c, spam_total, ham_total)).filter(|p| (p - 0.5).abs() >= MIN_STRENGTH).collect();
    if clues.is_empty() {
        return 0.5;
    }
    clues.sort_by(|a, b| (b - 0.5).abs().total_cmp(&(a - 0.5).abs()));
    clues.truncate(MAX_CLUES);
    let ln_spam: f64 = clues.iter().map(|p| p.max(1e-9).ln()).sum();
    let ln_ham: f64 = clues.iter().map(|p| (1.0 - p).max(1e-9).ln()).sum();
    let freedom = 2 * clues.len();
    let spamminess = 1.0 - chi2_q(-2.0 * ln_ham, freedom);
    let hamminess = 1.0 - chi2_q(-2.0 * ln_spam, freedom);
    f64::midpoint(spamminess - hamminess, 1.0)
}

/// Sensibilité du tri automatique (réglage de l'utilisateur).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Sensitivity {
    /// Seulement les messages presque sûrement indésirables.
    Careful,
    Normal,
    /// Davantage de messages classés, au risque d'erreurs.
    Strict,
}

impl Sensitivity {
    /// Score à partir duquel un message est classé indésirable.
    #[must_use]
    pub(crate) fn threshold(self) -> f64 {
        match self {
            Self::Careful => 0.97,
            Self::Normal => 0.92,
            Self::Strict => 0.85,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text<'a>(subject: &'a str, from: &'a str, body: &'a str) -> MessageText<'a> {
        MessageText { subject, from_email: from, text: body, sender_check: "" }
    }

    #[test]
    fn sp2_jetons_sans_doublon_et_bornes() {
        let m = MessageText {
            sender_check: "dmarc-fail",
            ..text("Gagnez un iPhone !", "Promo@Exemple.FR", "Gagnez vite, gagnez 100 € : cliquez 2026")
        };
        let t = tokens(&m);
        assert_eq!(&t[..3], ["from:promo@exemple.fr", "domain:exemple.fr", "check:dmarc-fail"]);
        assert!(t.contains(&"subject:gagnez".to_string()) && t.contains(&"subject:iphone".to_string()));
        assert!(t.contains(&"gagnez".to_string()) && t.contains(&"cliquez".to_string()));
        assert_eq!(t.iter().filter(|w| *w == "gagnez").count(), 1, "sans doublon");
        assert!(!t.contains(&"2026".to_string()) && !t.contains(&"un".to_string()), "nombres et mots courts écartés");
        let words = (0..1000).map(|i| format!("w{i}x")).collect::<Vec<_>>().join(" ");
        let long = format!("{}{words}", "mot ".repeat(10));
        assert_eq!(tokens(&text("", "", &long)).len(), MAX_TOKENS_PER_MESSAGE);
        assert!(tokens(&text("", "pas-une-adresse", "")).is_empty(), "adresse illisible : rien");
    }

    #[test]
    fn sp2_score_suit_les_signalements() {
        let spammy = TokenCount { spam: 30, ham: 1 };
        let hammy = TokenCount { spam: 1, ham: 30 };
        let unknown = TokenCount::default();
        assert!(score(&[spammy, spammy, spammy], 40, 40) > 0.95);
        assert!(score(&[hammy, hammy, hammy], 40, 40) < 0.05);
        assert!((score(&[unknown], 40, 40) - 0.5).abs() < 1e-9, "rien de connu : indécis");
        assert!((score(&[spammy], 0, 40) - 0.5).abs() < 1e-9, "modèle sans indésirable : indécis");
        let mixed = score(&[spammy, hammy], 40, 40);
        assert!((0.2..0.8).contains(&mixed), "{mixed}");
        // Un jeton vu une fois ne décide rien seul.
        assert!(score(&[TokenCount { spam: 1, ham: 0 }], 40, 40) < Sensitivity::Careful.threshold());
    }

    #[test]
    fn sp3_seuils_de_sensibilite() {
        assert!(Sensitivity::Careful.threshold() > Sensitivity::Normal.threshold());
        assert!(Sensitivity::Normal.threshold() > Sensitivity::Strict.threshold());
        assert!(chi2_q(0.0, 4) >= 1.0 - 1e-12 && chi2_q(1000.0, 4) < 1e-6);
    }
}
