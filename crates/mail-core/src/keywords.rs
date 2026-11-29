//! Mots-clés IMAP des messages (lot ET) : les étiquettes de Thunderbird
//! (`$label1` à `$label5`, et celles créées par l'utilisateur) et les marques
//! d'autres logiciels (`$Forwarded`, `$MDNSent`…). Gardés dans leur casse
//! (un nom en UTF-7 modifié, comme `&AOk-t&AOk-`, en dépend pour être relu),
//! triés et sans doublon sans tenir compte de la casse, comme IMAP.

/// Longueur maximale d'un mot-clé gardé, en octets.
pub const MAX_LEN: usize = 64;

/// Mots-clés gardés au plus par message ; les suivants sont ignorés.
pub const MAX_PER_MESSAGE: usize = 32;

/// Caractère permis dans un mot-clé : `atom-char` de la RFC 3501 (ASCII
/// visible, sans `( ) { % * " \ ]`).
fn is_atom_char(c: char) -> bool {
    c.is_ascii_graphic() && !matches!(c, '(' | ')' | '{' | '%' | '*' | '"' | '\\' | ']')
}

/// Mot-clé utilisable tel quel dans une commande IMAP (`STORE`, `SEARCH`,
/// `APPEND`) : de 1 à [`MAX_LEN`] caractères permis. Les drapeaux système
/// (`\Seen`…) n'en sont pas : la barre oblique est refusée.
#[must_use]
pub fn is_keyword(word: &str) -> bool {
    !word.is_empty() && word.len() <= MAX_LEN && word.chars().all(is_atom_char)
}

/// Mots-clés d'une liste de drapeaux IMAP : drapeaux système et mots
/// invalides écartés, triés et sans doublon (casse ignorée ; le premier
/// venu est gardé), au plus [`MAX_PER_MESSAGE`].
#[must_use]
pub fn normalize<'a>(flags: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut out: Vec<String> = flags.into_iter().filter(|f| is_keyword(f)).map(str::to_string).collect();
    out.sort_by_key(|k| k.to_ascii_lowercase());
    out.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    out.truncate(MAX_PER_MESSAGE);
    out
}

/// Le message porte-t-il ce mot-clé (casse ignorée) ?
#[must_use]
pub fn contains(keywords: &[String], keyword: &str) -> bool {
    keywords.iter().any(|k| k.eq_ignore_ascii_case(keyword))
}

/// Forme rangée dans le cache : mots-clés séparés par une espace.
#[must_use]
pub fn join(keywords: &[String]) -> String {
    keywords.join(" ")
}

/// Relit la forme du cache (voir [`join`]).
#[must_use]
pub fn split(stored: &str) -> Vec<String> {
    normalize(stored.split(' '))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn et_mots_cles_valides() {
        assert!(is_keyword("$label1"));
        assert!(is_keyword("$MDNSent"));
        assert!(is_keyword("devis_2026"));
        assert!(is_keyword("&AOk-t&AOk-"), "UTF-7 modifié de Thunderbird");
        assert!(!is_keyword(""));
        assert!(!is_keyword("\\Seen"), "drapeau système");
        assert!(!is_keyword("deux mots"));
        assert!(!is_keyword("x)\r\nA LOGOUT"), "injection de commande");
        assert!(!is_keyword("étiquette"), "hors ASCII");
        assert!(!is_keyword(&"a".repeat(MAX_LEN + 1)));
        assert!(is_keyword(&"a".repeat(MAX_LEN)));
    }

    #[test]
    fn et_mots_cles_normalises() {
        let flags = ["\\Seen", "$Label1", "$label1", "Travail", "\\Flagged", "bad word", "$Forwarded"];
        assert_eq!(normalize(flags), ["$Forwarded", "$Label1", "Travail"]);
        assert_eq!(normalize(["&AOk-t&AOk-"]), ["&AOk-t&AOk-"], "casse de l'UTF-7 gardée");
        assert!(contains(&normalize(flags), "$LABEL1"));
        let many: Vec<String> = (0..40).map(|n| format!("k{n:02}")).collect();
        assert_eq!(normalize(many.iter().map(String::as_str)).len(), MAX_PER_MESSAGE);
        assert_eq!(split(&join(&normalize(flags))), normalize(flags));
        assert_eq!(split(""), Vec::<String>::new());
    }

    #[test]
    fn et_drapeaux_imap_lus_et_rendus() {
        let flags = crate::model::Flags::from_imap(["\\Seen", "$label2", "\\Answered", "$Forwarded"]);
        assert!(flags.seen && flags.answered && !flags.flagged);
        assert_eq!(flags.keywords, ["$Forwarded", "$label2"]);
        assert_eq!(flags.to_imap(), ["\\Seen", "\\Answered", "$Forwarded", "$label2"]);
    }
}
