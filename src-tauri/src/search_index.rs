//! Index plein texte (lot VT2) : un fil d'arrière-plan tient à jour l'index
//! des messages en cache (objet, expéditeur, destinataires et corps), dans le
//! cache chiffré.
//!
//! Le cache retire lui-même, par ses déclencheurs, le document d'un message
//! supprimé ou modifié (`cache::SEARCH_SCHEMA`) ; ce fil ajoute ensuite ce qui
//! manque, par tranches : les textes sont lus sous le verrou du cache, le
//! corps est mis en texte hors du verrou, puis la tranche est écrite d'un
//! coup. Un corps chiffré n'est jamais indexé : seuls son objet, son
//! expéditeur et ses destinataires le sont.
//!
//! La recherche s'en sert depuis le lot VT3 (`Cache::search_page`).

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::cache::{Cache, IndexEntry, IndexSource};
use crate::router::lock_cache;

/// Messages lus puis écrits par tranche : le verrou du cache n'est jamais
/// tenu longtemps.
const BATCH: usize = 200;

/// Pause entre deux tranches d'un rattrapage : laisse passer les autres
/// travaux du cache.
const BETWEEN_BATCHES: Duration = Duration::from_millis(50);

/// Attente quand l'index est à jour, avant de regarder de nouveau.
const IDLE: Duration = Duration::from_secs(60);

/// Corps gardé au plus dans l'index, en caractères : au-delà (journaux,
/// exports collés dans un message), la fin n'est pas indexée.
const MAX_BODY_CHARS: usize = 200_000;

/// Lance le fil d'indexation (une fois, au démarrage).
pub(crate) fn start(cache: Arc<Mutex<Cache>>) {
    std::thread::spawn(move || {
        loop {
            let started = Instant::now();
            let mut total = 0usize;
            // Rang du dernier message vu : chaque tranche reprend après lui.
            let mut after = 0;
            loop {
                match step(&cache, &mut after) {
                    Ok(None) => break,
                    Ok(Some(n)) => total += n,
                    Err(e) => {
                        crate::diag::report(&format_args!("index plein texte : {e}"));
                        break;
                    }
                }
                std::thread::sleep(BETWEEN_BATCHES);
            }
            if total > 0 {
                note(&cache, total, started.elapsed());
            }
            std::thread::sleep(IDLE);
        }
    });
}

/// Une tranche, après le rang `after` (avancé jusqu'au dernier message
/// lu) : rend le nombre de messages indexés, ou `None` quand il n'y a plus
/// rien à lire. Un message laissé de côté (supprimé, ou corps arrivé
/// entre-temps) est repris au passage suivant.
fn step(cache: &Mutex<Cache>, after: &mut i64) -> Result<Option<usize>, String> {
    let pending = lock_cache(cache).index_pending(*after, BATCH)?;
    let Some(last) = pending.last() else { return Ok(None) };
    *after = last.row;
    let entries: Vec<IndexEntry> = pending.into_iter().map(entry).collect();
    lock_cache(cache).index_put(&entries).map(Some)
}

/// Textes à indexer d'un message : son corps mis en texte.
fn entry(source: IndexSource) -> IndexEntry {
    let had_body = source.html.is_some();
    let body = source.html.as_deref().map_or_default(body_text);
    IndexEntry {
        account: source.account,
        path: source.path,
        uid: source.uid,
        subject: source.subject,
        sender: source.sender,
        recipients: source.recipients,
        body,
        had_body,
    }
}

/// Corps HTML mis en texte, borné à [`MAX_BODY_CHARS`].
fn body_text(html: &str) -> String {
    let mut text = mail_core::compose::html_to_text(html);
    if let Some((end, _)) = text.char_indices().nth(MAX_BODY_CHARS) {
        text.truncate(end);
    }
    text
}

/// Journal détaillé (mesure demandée par le plan de la 0.8.0) : messages
/// indexés, durée, et taille de l'index.
fn note(cache: &Mutex<Cache>, added: usize, took: Duration) {
    let stats = lock_cache(cache).index_stats();
    match stats {
        Ok((docs, size)) => {
            let size = size.map_or_else(|| "taille inconnue".to_owned(), |bytes| format!("{} Ko", bytes / 1024));
            crate::diag::detail(&format_args!(
                "index plein texte : {added} message(s) ajouté(s) en {} ms ; {docs} message(s) indexé(s), {size}",
                took.as_millis()
            ));
        }
        Err(e) => crate::diag::report(&format_args!("index plein texte : {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vt2_corps_mis_en_texte_et_borne() {
        assert!(body_text("<p>Réunion <b>jeudi</b></p>").contains("Réunion jeudi"));
        let long = format!("<p>{}</p>", "é".repeat(MAX_BODY_CHARS + 10));
        assert_eq!(body_text(&long).chars().count(), MAX_BODY_CHARS, "coupé sur un caractère entier");
    }

    #[test]
    fn vt2_corps_absent_ou_chiffre_non_indexe() {
        let source = IndexSource { subject: "Facture".into(), html: None, ..IndexSource::default() };
        let e = entry(source);
        assert_eq!((e.body.as_str(), e.had_body, e.subject.as_str()), ("", false, "Facture"));
    }
}
