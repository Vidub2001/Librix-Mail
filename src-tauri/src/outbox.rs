//! Boîte d'envoi (lot BE1) : les messages à envoyer attendent dans le cache
//! chiffré (`outbox`), et un seul fil les confie à l'envoi quand leur heure
//! est venue.
//!
//! Deux sortes de messages y passent : les envois retenus quelques secondes,
//! le temps de pouvoir les annuler (lot W1), et les messages programmés
//! (lot W2). Librix Mail fermé, rien ne part ; au démarrage suivant, ceux dont
//! l'heure est passée partent au premier passage, y compris un envoi retenu
//! dont le délai n'était pas fini.
//!
//! Un message y est gardé avec l'emplacement réel (compte, dossier, UID) des
//! messages qu'il désigne — celui auquel il répond, son brouillon, ceux d'où
//! viennent ses pièces jointes transférées — et non avec leurs numéros, qui
//! sont redistribués à chaque lancement : après un redémarrage, un numéro
//! gardé désignerait un autre message.
//!
//! Un essai manqué (lot BE2) est refait plus tard si l'échec est passager
//! (réseau, serveur indisponible, refus temporaire), jusqu'à cinq fois en
//! une heure environ, puis le message est rendu à la rédaction. Un envoi
//! dont on ne sait pas s'il est parti (connexion coupée après le contenu,
//! Librix Mail fermé pendant l'envoi) n'est jamais refait à l'aveugle : il
//! est cherché par son `Message-ID` dans « Éléments envoyés », et refait
//! seulement chez un service qui y range lui-même ses copies (Gmail,
//! Outlook.com), où ne pas l'y trouver prouve qu'il n'est pas parti.
//!
//! Les messages à chiffrer n'y entrent pas encore : jamais gardés en clair,
//! même dans le cache, ils restent retenus en mémoire ([`HeldSends`]) et ne
//! peuvent pas être programmés.

use std::collections::hash_map::Entry;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::cache::{Cache, ImapRef, OutboxEntry, OutboxRow, OutboxState};
use crate::router::{lock_cache, AttachmentInput, Router, SendReport};
use crate::transport::SendFate;
use crate::windows::Returned;
use crate::AppState;

/// Délai d'annulation le plus long accepté : un réglage plus long est ramené à cette valeur.
pub(crate) const MAX_DELAY: Duration = Duration::from_secs(30);

/// Intervalle entre deux regards sur l'annulation d'un envoi retenu en
/// mémoire : assez court pour qu'un clic sur « Annuler » arrête l'attente
/// sans délai visible.
const POLL: Duration = Duration::from_millis(100);

/// Intervalle le plus long entre deux passages du fil : un message part au
/// plus tard 20 s après son heure, Librix Mail ouvert, même si l'horloge a
/// été changée entre-temps.
const TICK: Duration = Duration::from_secs(20);

/// Heure d'envoi programmée la plus lointaine acceptée : un an.
pub(crate) const MAX_AHEAD: i64 = 366 * 24 * 3600;

/// Tolérance pour une heure à peine passée (choix fait juste avant minuit,
/// horloge un peu en avance) : le message part au prochain passage.
pub(crate) const GRACE: i64 = 5 * 60;

/// Envois menés de front, au plus : au démarrage après une longue absence,
/// les messages en retard n'ouvrent pas tous une connexion en même temps.
const MAX_IN_FLIGHT: usize = 3;

/// Raison gardée avec un envoi interrompu par l'arrêt de Librix Mail (un
/// code, pas un texte : traduit à l'affichage, [`reason`]). Il est vérifié
/// par son `Message-ID` avant d'être refait.
const INTERRUPTED: &str = "interrupted";

/// Raison gardée avec un envoi dont le serveur n'a pas confirmé la réception
/// (lot BE2), chez un service qui range ses copies : vérifié avant d'être refait.
const UNCERTAIN: &str = "uncertain";

/// Délais avant les nouveaux essais d'un envoi qui échoue passagèrement
/// (lot BE2), en secondes : 1, 2, 5, 15 et 30 min, soit environ une heure.
/// Au-delà, le message est rendu à la rédaction.
const RETRY_DELAYS: [i64; 5] = [60, 120, 300, 900, 1_800];

/// Réveil anticipé du fil (message déposé, « Envoyer maintenant », envoi fini),
/// sans attendre le passage suivant.
static WAKE: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());

/// Envois en cours, confiés par le fil de la boîte d'envoi.
static IN_FLIGHT: AtomicUsize = AtomicUsize::new(0);

/// Heure actuelle, en millisecondes Unix.
pub(crate) fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

/// Heure actuelle, en secondes Unix.
pub(crate) fn now() -> i64 {
    now_ms() / 1000
}

/// Heure d'envoi (millisecondes Unix) d'un message à chiffrer retenu en
/// mémoire `delay` à partir de maintenant ([`HeldSends::wait`]).
pub(crate) fn held_until_ms(delay: Duration) -> i64 {
    now_ms().saturating_add(i64::try_from(delay.min(MAX_DELAY).as_millis()).unwrap_or(i64::MAX))
}

/// Heure d'envoi (secondes Unix) d'un message retenu `delay` à partir de
/// `now_ms` : arrondie à la seconde suivante, pour qu'il ne parte jamais avant
/// la fin du délai affiché ; sans délai, tout de suite.
fn due_after(delay: Duration, now_ms: i64) -> i64 {
    if delay.is_zero() {
        return now_ms / 1000;
    }
    let delay_ms = i64::try_from(delay.min(MAX_DELAY).as_millis()).unwrap_or(i64::MAX);
    now_ms.saturating_add(delay_ms).saturating_add(999) / 1000
}

/// Attente du fil avant son prochain passage : jusqu'à l'heure `due` du
/// prochain message (secondes Unix), au plus [`TICK`].
fn pause_until(due: Option<i64>, now_ms: i64) -> Duration {
    let Some(due) = due else { return TICK };
    let left = due.saturating_mul(1000).saturating_sub(now_ms);
    Duration::from_millis(u64::try_from(left).unwrap_or(0)).min(TICK)
}

// ------------------------------------------------------------------ message gardé

/// Emplacement d'un message sur son serveur, tel que gardé avec un message en attente.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Place {
    account: String,
    mailbox: String,
    uid: u32,
}

impl From<ImapRef> for Place {
    fn from(r: ImapRef) -> Self {
        Self { account: r.account, mailbox: r.mailbox, uid: r.uid }
    }
}

impl From<Place> for ImapRef {
    fn from(p: Place) -> Self {
        Self { account: p.account, mailbox: p.mailbox, uid: p.uid }
    }
}

/// Pièce jointe d'un message en attente : son contenu (`data`, en base64), ou
/// la pièce de rang `index` du message gardé à `place` (transfert).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct QueuedAttachment {
    name: String,
    content_type: String,
    data: Option<String>,
    place: Option<Place>,
    index: Option<u32>,
}

/// Message en attente dans la boîte d'envoi, tel qu'écrit dans le cache.
///
/// Les messages programmés par une version précédente (lot W2) y étaient
/// écrits avec des numéros de message (`answeredId`, `draftId`, `messageId`
/// d'une pièce jointe), qui ne valent plus rien après un redémarrage. Ces
/// champs ne sont plus lus : un tel message part sans marquer « répondu », et
/// échoue (« pièce jointe incomplète ») s'il transférait une pièce jointe, au
/// lieu de partir avec celle d'un autre message.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct Queued {
    account_id: String,
    pub(crate) draft: mail_core::Draft,
    attachments: Vec<QueuedAttachment>,
    /// Message auquel on répond (marqué « répondu » après l'envoi).
    answered: Option<Place>,
    /// Brouillon enregistré de ce message (supprimé après l'envoi).
    draft_place: Option<Place>,
    /// Fenêtre de rédaction d'où vient le message : sa copie de secours.
    window: String,
}

impl Queued {
    /// Prépare `message` pour le cache : les numéros de message deviennent des
    /// emplacements. Un message à marquer « répondu » ou un brouillon qu'on ne
    /// sait plus situer est oublié (l'envoi compte davantage) ; une pièce
    /// jointe à transférer qu'on ne sait plus situer est refusée.
    fn freeze(message: Returned, cache: &Cache) -> Result<Self, String> {
        let place = |id: Option<u64>| id.and_then(|id| cache.imap_ref(id)).map(Place::from);
        let attachments = message
            .attachments
            .into_iter()
            .map(|a| -> Result<QueuedAttachment, String> {
                let place = match a.message_id {
                    Some(id) if a.data.is_none() => {
                        Some(cache.imap_ref(id).map(Place::from).ok_or_else(|| tr!("pièce jointe incomplète : {name}", name = a.name))?)
                    }
                    _ => None,
                };
                Ok(QueuedAttachment { name: a.name, content_type: a.content_type, data: a.data, place, index: a.index })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(Self {
            account_id: message.account_id,
            draft: message.draft,
            attachments,
            answered: place(message.answered_id),
            draft_place: place(message.draft_id),
            window: message.window,
        })
    }

    /// Rend le message prêt à l'envoi (ou à la rédaction) : les emplacements
    /// redeviennent des numéros de message, valables pour cette session.
    fn thaw(self, cache: &mut Cache) -> Returned {
        let mut id = |place: Option<Place>| place.map(|p| cache.id_for(p.into()));
        let attachments = self
            .attachments
            .into_iter()
            .map(|a| AttachmentInput { name: a.name, content_type: a.content_type, data: a.data, message_id: id(a.place), index: a.index })
            .collect();
        Returned {
            account_id: self.account_id,
            draft: self.draft,
            attachments,
            answered_id: id(self.answered),
            draft_id: id(self.draft_place),
            window: self.window,
        }
    }

    /// Lit un message gardé dans le cache.
    pub(crate) fn read(data: &str) -> Result<Self, String> {
        serde_json::from_str(data).map_err(|e| e.to_string())
    }

    fn write(&self) -> Result<String, String> {
        serde_json::to_string(self).map_err(|e| e.to_string())
    }
}

// ------------------------------------------------------------------ dépôt et retrait

/// Dépose un message à envoyer : retenu `delay` (annulable d'ici là par
/// [`cancel`]), ou à envoyer tout de suite. Rend son heure d'envoi, en
/// secondes Unix : l'avis « Envoi dans … » s'y cale. Refusé si un message de
/// même clé d'envoi attend déjà (le même message envoyé deux fois).
pub(crate) fn enqueue(cache: &Mutex<Cache>, message: Returned, delay: Option<Duration>) -> Result<i64, String> {
    let mut c = lock_cache(cache);
    let queued = Queued::freeze(message, &c)?;
    let data = queued.write()?;
    let send_key = if mail_core::compose::send_key_bytes(&queued.draft.send_key).is_some() { queued.draft.send_key.as_str() } else { "" };
    let entry = OutboxEntry {
        account: &queued.account_id,
        send_key,
        state: OutboxState::Held,
        due_at: due_after(delay.unwrap_or_default(), now_ms()),
        origin: &queued.window,
        data: &data,
    };
    match c.outbox_put(&entry)? {
        Some(_) => {
            crate::diag::detail(&format_args!(
                "boîte d'envoi : message de {} déposé par la fenêtre {}, heure d'envoi {}, annulable : {}",
                queued.account_id,
                entry.origin,
                relative(entry.due_at, now()),
                if send_key.is_empty() { "non" } else { "oui" }
            ));
            Ok(entry.due_at)
        }
        None => Err(tr!("Ce message est déjà en attente d'envoi.").into()),
    }
}

/// Programme un message pour `send_at` (secondes Unix) et rend son numéro. Il
/// est désormais gardé par la boîte d'envoi : la copie de secours de la
/// fenêtre `label` ne sert plus, elle est retirée.
pub(crate) fn schedule(cache: &Mutex<Cache>, message: Returned, send_at: i64, label: &str) -> Result<i64, String> {
    let mut c = lock_cache(cache);
    let queued = Queued::freeze(message, &c)?;
    let data = queued.write()?;
    let entry =
        OutboxEntry { account: &queued.account_id, send_key: "", state: OutboxState::Scheduled, due_at: send_at, origin: "", data: &data };
    let id = c.outbox_put(&entry)?.ok_or_else(|| tr!("Ce message est déjà en attente d'envoi.").to_owned())?;
    crate::diag::detail(&format_args!(
        "boîte d'envoi : message de {} programmé, heure d'envoi {}",
        queued.account_id,
        relative(send_at, now())
    ));
    if let Err(e) = c.backup_remove(label) {
        crate::diag::report(&e);
    }
    Ok(id)
}

/// Annule l'envoi retenu de clé `send_key` et rend le message à la rédaction ;
/// `None` s'il est déjà parti, ou inconnu.
pub(crate) fn cancel(cache: &Mutex<Cache>, send_key: &str) -> Result<Option<Returned>, String> {
    let mut c = lock_cache(cache);
    let Some(row) = c.outbox_cancel(send_key)? else { return Ok(None) };
    Queued::read(&row.data).map(|queued| Some(queued.thaw(&mut c)))
}

/// Retire un message programmé et le rend (pour le modifier, ou rien pour le
/// supprimer) ; `None` s'il est déjà parti.
pub(crate) fn unschedule(cache: &Mutex<Cache>, id: i64) -> Result<Option<Returned>, String> {
    let mut c = lock_cache(cache);
    let Some(row) = c.outbox_take(id)? else { return Ok(None) };
    Queued::read(&row.data).map(|queued| Some(queued.thaw(&mut c)))
}

// ------------------------------------------------------------------ fil d'envoi

/// Lance le fil de la boîte d'envoi (une fois, au démarrage).
pub(crate) fn start(app: AppHandle) {
    std::thread::spawn(move || {
        recover(&app);
        loop {
            let pause = dispatch(&app);
            let (lock, wake) = &WAKE;
            let woken = lock.lock().unwrap_or_else(PoisonError::into_inner);
            let (mut woken, _) = wake.wait_timeout_while(woken, pause, |w| !*w).unwrap_or_else(PoisonError::into_inner);
            *woken = false;
        }
    });
}

/// Fait passer le fil tout de suite.
pub(crate) fn wake() {
    let (lock, wake) = &WAKE;
    *lock.lock().unwrap_or_else(PoisonError::into_inner) = true;
    wake.notify_one();
}

/// Au démarrage : les envois interrompus par l'arrêt précédent sont repris,
/// vérifiés d'abord par leur `Message-ID` (lot BE2).
fn recover(app: &AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        crate::diag::report("boîte d'envoi : état de l'application introuvable, reprise des envois interrompus impossible");
        return;
    };
    note_contents(&state.cache, "au démarrage");
    let recovered = lock_cache(&state.cache).outbox_recover(INTERRUPTED);
    match recovered {
        Ok(()) => note_contents(&state.cache, "après la reprise"),
        Err(e) => crate::diag::report(&e),
    }
}

/// Journal détaillé (mesure, essai de BE1 du 14 décembre 2026 : un message
/// programmé à 18 h 10 n'est pas parti) : contenu de la boîte d'envoi, par
/// état, avec l'écart entre la plus proche heure d'envoi et maintenant.
fn note_contents(cache: &Mutex<Cache>, when: &str) {
    let summary = lock_cache(cache).outbox_summary();
    match summary {
        Ok(rows) if rows.is_empty() => crate::diag::detail(&format_args!("boîte d'envoi {when} : vide")),
        Ok(rows) => {
            let now = now();
            let parts = rows
                .iter()
                .map(|(state, count, due)| format!("{count} {state} (le plus proche : {})", relative(*due, now)))
                .collect::<Vec<_>>()
                .join(", ");
            crate::diag::detail(&format_args!("boîte d'envoi {when} : {parts}"));
        }
        Err(e) => crate::diag::report(&e),
    }
}

/// Écart lisible entre l'heure `due` et `now` (secondes Unix).
fn relative(due: i64, now: i64) -> String {
    let delta = due.saturating_sub(now);
    if delta >= 0 {
        format!("dans {delta} s")
    } else {
        format!("en retard de {} s", delta.unsigned_abs())
    }
}

/// Confie à l'envoi les messages dont l'heure est passée, et rend l'attente
/// avant le prochain passage.
fn dispatch(app: &AppHandle) -> Duration {
    let Some(state) = app.try_state::<AppState>() else { return TICK };
    loop {
        // Tous les envois permis sont en cours : celui qui finit réveille le fil.
        if IN_FLIGHT.load(Ordering::SeqCst) >= MAX_IN_FLIGHT {
            return TICK;
        }
        let claimed = lock_cache(&state.cache).outbox_claim(now());
        match claimed {
            Ok(Some(row)) => {
                crate::diag::detail(&format_args!(
                    "boîte d'envoi : envoi d'un message {} de {}, heure prévue {}",
                    match row.state {
                        OutboxState::Scheduled => "programmé",
                        OutboxState::Retry => "repris",
                        _ => "retenu",
                    },
                    row.account,
                    relative(row.due_at, now())
                ));
                launch(app, &state, row);
            }
            Ok(None) => break,
            Err(e) => {
                crate::diag::report(&e);
                return TICK;
            }
        }
    }
    let due = lock_cache(&state.cache).outbox_next_due();
    match due {
        Ok(due) => pause_until(due, now_ms()),
        Err(e) => {
            crate::diag::report(&e);
            TICK
        }
    }
}

/// Envoi en cours, compté tant qu'il dure : à sa fin, même par une panique,
/// la place est rendue et le fil réveillé pour les messages suivants.
struct Flight;

impl Flight {
    fn start() -> Self {
        IN_FLIGHT.fetch_add(1, Ordering::SeqCst);
        Self
    }
}

impl Drop for Flight {
    fn drop(&mut self) {
        IN_FLIGHT.fetch_sub(1, Ordering::SeqCst);
        wake();
    }
}

/// Envoie `row`, déjà à l'état « en cours », dans son propre fil : un envoi
/// lent ne retarde pas les autres.
fn launch(app: &AppHandle, state: &AppState, row: OutboxRow) {
    // Il apparaît « en cours » dans la liste « À envoyer » (lot BE3) : la
    // fenêtre principale la relit.
    crate::windows::scheduled_changed(app, None);
    let flight = Flight::start();
    let (app, router, cache) = (app.clone(), Arc::clone(&state.router), Arc::clone(&state.cache));
    std::thread::spawn(move || {
        let _flight = flight;
        send(&app, &router, &cache, &row);
    });
}

/// Envoie un message de la boîte d'envoi (même compte rendu qu'un envoi
/// ordinaire), puis en règle la suite : parti, nouvel essai plus tard, ou
/// rendu à la rédaction (lot BE2).
fn send(app: &AppHandle, router: &Router, cache: &Arc<Mutex<Cache>>, row: &OutboxRow) {
    let queued = match Queued::read(&row.data) {
        Ok(queued) => queued,
        // Seulement après un changement de format : signalé, pas envoyé.
        Err(e) => {
            crate::diag::report(&format_args!("message de la boîte d'envoi illisible, non envoyé : {e}"));
            done(cache, row.id);
            return;
        }
    };
    let account = queued.account_id.clone();
    let keeps_copy = router.keeps_sent_copy(&account);
    // Essai précédent peut-être abouti : le message est d'abord cherché.
    if needs_check(row) {
        let found = match router.message_id_for(&account, &queued.draft) {
            Some(message_id) => router.sent_copy_exists(&account, &message_id).map(Some),
            None => Ok(None),
        };
        crate::diag::detail(&format_args!("boîte d'envoi : vérification d'un envoi repris de {account} : {found:?}"));
        match found {
            Ok(Some(true)) => {
                let recipients = u32::try_from(queued.draft.recipients().len()).unwrap_or(u32::MAX);
                let message = queued.thaw(&mut lock_cache(cache));
                done(cache, row.id);
                crate::windows::scheduled_changed(app, None);
                let warning = tr!("Parti malgré l'interruption : sa copie est dans « Éléments envoyés ».").to_owned();
                let report = SendReport { recipients, saved_in: None, warning: Some(warning) };
                crate::commands::send_succeeded(app, cache, message, &report);
                return;
            }
            // Introuvable chez un service qui range ses copies : pas parti.
            Ok(Some(false)) if keeps_copy => {}
            // Introuvable ailleurs, ou sans `Message-ID` stable : on ne sait pas.
            Ok(_) => {
                give_up(app, cache, row.id, &unsure_text(&row.last_error));
                return;
            }
            // Serveur injoignable : la vérification attend le prochain essai.
            Err(e) => {
                match RETRY_DELAYS.get(usize::try_from(row.attempts).unwrap_or(usize::MAX)) {
                    Some(&delay) => defer(app, cache, row, delay, &row.last_error, &e),
                    None => give_up(app, cache, row.id, &unsure_text(&row.last_error)),
                }
                return;
            }
        }
    }
    let message = queued.thaw(&mut lock_cache(cache));
    // Une panique pendant l'envoi est arrêtée ici : le message reste dans la
    // boîte d'envoi, rendu à la rédaction comme un échec.
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| crate::commands::attempt(router, &message)));
    match result {
        Ok(Ok(report)) => {
            done(cache, row.id);
            crate::windows::scheduled_changed(app, None);
            crate::commands::send_succeeded(app, cache, message, &report);
        }
        Ok(Err(e)) => {
            let error = e.to_string();
            match after_failure(e.fate, row.attempts, keeps_copy) {
                AfterFailure::Retry { delay, check } => {
                    defer(app, cache, row, delay, if check { UNCERTAIN } else { error.as_str() }, &error);
                }
                AfterFailure::Fail => {
                    let text = match e.fate {
                        SendFate::Uncertain => tr!(
                            "Envoi incertain : le serveur n'a pas confirmé la réception ({e}). Le message est peut-être déjà parti : vérifiez « Éléments envoyés » ou auprès du destinataire avant de le renvoyer.",
                            e = error
                        ),
                        SendFate::Retry => tr!("Toujours impossible après plusieurs essais : {e}", e = error),
                        SendFate::Refused => error,
                    };
                    give_up(app, cache, row.id, &text);
                }
            }
        }
        Err(_) => {
            crate::diag::report("envoi interrompu par une erreur interne");
            give_up(app, cache, row.id, tr!("Erreur interne pendant l'envoi : vérifiez « Éléments envoyés » avant de renvoyer."));
        }
    }
}

/// Suite d'un essai manqué (lot BE2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AfterFailure {
    /// Nouvel essai dans `delay` secondes ; `check` : chercher d'abord le
    /// message dans « Éléments envoyés », l'essai manqué a pu aboutir.
    Retry { delay: i64, check: bool },
    /// Rendu à la rédaction.
    Fail,
}

/// Suite d'un essai manqué selon ce que l'échec dit du message, les nouveaux
/// essais déjà faits, et si le service range lui-même ses copies.
fn after_failure(fate: SendFate, attempts: u32, keeps_copy: bool) -> AfterFailure {
    let Some(&delay) = RETRY_DELAYS.get(usize::try_from(attempts).unwrap_or(usize::MAX)) else { return AfterFailure::Fail };
    match fate {
        SendFate::Retry => AfterFailure::Retry { delay, check: false },
        // Vérifiable seulement chez un service qui range ses copies.
        SendFate::Uncertain if keeps_copy => AfterFailure::Retry { delay, check: true },
        SendFate::Uncertain | SendFate::Refused => AfterFailure::Fail,
    }
}

/// Un nouvel essai qui doit d'abord chercher le message : interrompu, ou
/// sans confirmation du serveur.
fn needs_check(row: &OutboxRow) -> bool {
    row.state == OutboxState::Retry && (row.last_error == INTERRUPTED || row.last_error == UNCERTAIN)
}

/// Texte d'un envoi dont on ne sait pas s'il est parti, rendu à la rédaction.
fn unsure_text(code: &str) -> String {
    let what = if code == INTERRUPTED {
        tr!("Envoi interrompu par la fermeture de Librix Mail.")
    } else {
        tr!("Le serveur n'a pas confirmé la réception du message.")
    };
    tr!("{what} Il est peut-être déjà parti : vérifiez « Éléments envoyés » ou auprès du destinataire avant de le renvoyer.", what = what)
}

/// Raison lisible du dernier échec d'un message en attente d'un nouvel essai.
pub(crate) fn reason(last_error: &str) -> String {
    match last_error {
        INTERRUPTED => tr!("Envoi interrompu par la fermeture de Librix Mail : vérifié avant un nouvel essai.").to_owned(),
        UNCERTAIN => tr!("Réception non confirmée par le serveur : vérifiée avant un nouvel essai.").to_owned(),
        other => other.to_owned(),
    }
}

/// Nouvel essai dans `delay` secondes, avec `stored` gardé comme raison (un
/// code ou le texte de l'erreur) ; la fenêtre principale l'annonce avec `shown`.
fn defer(app: &AppHandle, cache: &Mutex<Cache>, row: &OutboxRow, delay: i64, stored: &str, shown: &str) {
    let at = now().saturating_add(delay);
    if let Err(e) = lock_cache(cache).outbox_retry(row.id, at, stored) {
        crate::diag::report(&e);
    }
    crate::diag::detail(&format_args!("boîte d'envoi : nouvel essai {} pour {}", relative(at, now()), row.account));
    crate::windows::send_deferred(app, &row.account, at, shown);
    crate::windows::scheduled_changed(app, None);
}

/// Échec définitif : le message attend dans la boîte d'envoi que la fenêtre
/// principale le rende à la rédaction ; notification du bureau (la fenêtre
/// est peut-être cachée dans la zone de notification).
fn give_up(app: &AppHandle, cache: &Mutex<Cache>, id: i64, error: &str) {
    if let Err(e) = lock_cache(cache).outbox_fail(id, error) {
        crate::diag::report(&e);
    }
    crate::idle::desktop_notify(app, tr!("Message non envoyé"), error, "dialog-error", "email", &crate::idle::Target::Window);
    crate::windows::outbox_failed(app);
    crate::windows::scheduled_changed(app, None);
}

/// Retire un message dont l'envoi est terminé.
fn done(cache: &Mutex<Cache>, id: i64) {
    if let Err(e) = lock_cache(cache).outbox_done(id) {
        crate::diag::report(&e);
    }
}

/// Messages en échec définitif, retirés de la boîte d'envoi pour être rendus
/// à la rédaction, chacun une seule fois (lot BE2).
///
/// # Errors
///
/// Cache illisible.
pub(crate) fn take_failed(cache: &Mutex<Cache>) -> Result<Vec<crate::windows::SendFailed>, String> {
    let mut c = lock_cache(cache);
    let rows = c.outbox_take_failed()?;
    Ok(rows
        .into_iter()
        .filter_map(|row| match Queued::read(&row.data) {
            Ok(queued) => Some(crate::windows::SendFailed { error: reason(&row.last_error), message: queued.thaw(&mut c) }),
            Err(e) => {
                crate::diag::report(&format_args!("message en échec illisible, non rendu : {e}"));
                None
            }
        })
        .collect())
}

/// Réseau revenu (lot BE2) : les nouveaux essais partent tout de suite.
pub(crate) fn retry_now(cache: &Mutex<Cache>) {
    match lock_cache(cache).outbox_retry_now(now()) {
        Ok(true) => wake(),
        Ok(false) => {}
        Err(e) => crate::diag::report(&e),
    }
}

// ------------------------------------------------------------------ envois retenus en mémoire

/// Sort d'un envoi retenu, une fois le délai écoulé ou l'annulation demandée.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Outcome {
    /// Le délai est passé sans annulation : le message part.
    Send,
    /// L'utilisateur a annulé : le message est rendu à la rédaction.
    Cancelled,
}

/// Envois à chiffrer en attente de leur délai, par clé d'envoi : gardés en
/// mémoire seulement (voir le haut du module).
#[derive(Debug, Default)]
pub struct HeldSends {
    held: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl HeldSends {
    /// Retient l'envoi `key` : [`HeldSends::cancel`] peut l'annuler jusqu'à
    /// la fin de [`HeldSends::wait`]. `None` si cette clé est déjà retenue :
    /// le même message envoyé deux fois, que l'appelant refuse (la remplacer
    /// rendrait le premier envoi impossible à annuler).
    pub(crate) fn hold(&self, key: &str) -> Option<Arc<AtomicBool>> {
        match self.lock().entry(key.to_owned()) {
            Entry::Occupied(_) => None,
            Entry::Vacant(slot) => Some(Arc::clone(slot.insert(Arc::new(AtomicBool::new(false))))),
        }
    }

    /// Annule un envoi encore retenu. `false` s'il est déjà parti, ou inconnu :
    /// la décision est prise sous le même verrou que la fin du délai, un envoi
    /// n'est donc jamais à la fois annulé et envoyé.
    pub(crate) fn cancel(&self, key: &str) -> bool {
        self.lock().get(key).is_some_and(|flag| {
            flag.store(true, Ordering::SeqCst);
            true
        })
    }

    /// Attend `delay` (au plus [`MAX_DELAY`]), en sortant dès que l'envoi est
    /// annulé, puis le retire de la liste : son sort est alors fixé.
    pub(crate) fn wait(&self, key: &str, flag: &AtomicBool, delay: Duration) -> Outcome {
        let end = Instant::now() + delay.min(MAX_DELAY);
        while !flag.load(Ordering::SeqCst) {
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            std::thread::sleep(left.min(POLL));
        }
        self.release(key)
    }

    /// Fin du délai : l'envoi quitte la liste ; annulé si on l'a demandé avant.
    fn release(&self, key: &str) -> Outcome {
        match self.lock().remove(key) {
            Some(flag) if flag.load(Ordering::SeqCst) => Outcome::Cancelled,
            _ => Outcome::Send,
        }
    }

    /// La liste ne porte aucun invariant entre ses entrées : après une panique
    /// d'un autre fil, elle reste utilisable telle quelle.
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicBool>>> {
        self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "0123456789abcdef0123456789abcdef";

    fn place(uid: u32) -> ImapRef {
        ImapRef { account: "a1".into(), mailbox: "INBOX".into(), uid }
    }

    fn returned(subject: &str, attachments: Vec<AttachmentInput>, answered_id: Option<u64>) -> Returned {
        let draft =
            mail_core::Draft { subject: subject.into(), to: vec!["a@example.fr".into()], send_key: KEY.into(), ..Default::default() };
        Returned { account_id: "a1".into(), draft, attachments, answered_id, draft_id: None, window: "compose-1".into() }
    }

    fn attachment(data: Option<&str>, message_id: Option<u64>) -> AttachmentInput {
        AttachmentInput {
            name: "a.pdf".into(),
            content_type: "application/pdf".into(),
            data: data.map(str::to_owned),
            message_id,
            index: Some(1),
        }
    }

    #[test]
    fn be1_emplacements_gardes_pas_les_numeros() {
        let mut before = Cache::in_memory().expect("cache");
        let answered = before.id_for(place(7));
        let source = before.id_for(place(9));
        let message = returned("Transfert", vec![attachment(None, Some(source)), attachment(Some("QQ=="), None)], Some(answered));
        let data = Queued::freeze(message, &before).expect("gardé").write().expect("écrit");
        // Redémarrage : les numéros sont redistribués, à d'autres messages.
        let mut after = Cache::in_memory().expect("cache");
        assert_eq!(after.id_for(place(1)), answered, "le même numéro désigne maintenant un autre message");
        let back = Queued::read(&data).expect("lu").thaw(&mut after);
        assert_eq!(back.answered_id.and_then(|id| after.imap_ref(id)), Some(place(7)), "le message auquel on répondait");
        let forwarded = &back.attachments[0];
        assert_eq!(forwarded.message_id.and_then(|id| after.imap_ref(id)), Some(place(9)), "le message d'où vient la pièce jointe");
        assert_eq!((forwarded.index, forwarded.data.as_deref()), (Some(1), None));
        assert_eq!((back.attachments[1].data.as_deref(), back.attachments[1].message_id), (Some("QQ=="), None));
        assert_eq!((back.draft.subject.as_str(), back.window.as_str()), ("Transfert", "compose-1"));
    }

    #[test]
    fn be1_piece_jointe_qu_on_ne_sait_plus_situer_refusee() {
        let cache = Cache::in_memory().expect("cache");
        let refused = Queued::freeze(returned("Transfert", vec![attachment(None, Some(123))], None), &cache);
        assert!(matches!(refused, Err(e) if e.contains("a.pdf")), "numéro inconnu : refusé plutôt que deviné");
        // Message auquel on répondait introuvable : l'envoi compte davantage que le marqueur.
        let kept = Queued::freeze(returned("Réponse", Vec::new(), Some(123)), &cache).expect("gardé");
        assert_eq!(kept.answered, None);
    }

    #[test]
    fn be1_message_programme_par_une_version_precedente() {
        // Tel qu'écrit par le lot W2 : des numéros de message, qui ne valent plus rien.
        let data = r#"{"accountId":"a1","draft":{"subject":"Ancien","to":["a@example.fr"]},
            "attachments":[{"name":"a.pdf","contentType":"application/pdf","data":null,"messageId":1099511627776,"index":0},
                           {"name":"b.txt","contentType":"text/plain","data":"QQ==","messageId":null,"index":null}],
            "answeredId":1099511627777,"draftId":null,"window":""}"#;
        let mut cache = Cache::in_memory().expect("cache");
        // Dans cette session, ces numéros désignent d'autres messages.
        let (first, second) = (cache.id_for(place(1)), cache.id_for(place(2)));
        assert_eq!((first, second), (1_099_511_627_776, 1_099_511_627_777));
        let back = Queued::read(data).expect("lu").thaw(&mut cache);
        assert_eq!(back.draft.subject, "Ancien");
        assert_eq!(back.answered_id, None, "aucun autre message marqué « répondu »");
        let forwarded = &back.attachments[0];
        assert_eq!((forwarded.message_id, forwarded.data.as_deref()), (None, None), "incomplète : l'envoi échoue, rien ne part à sa place");
        assert_eq!(back.attachments[1].data.as_deref(), Some("QQ=="), "pièce jointe fournie avec le message : gardée");
    }

    #[test]
    fn be2_suite_d_un_essai_manque() {
        use AfterFailure::{Fail, Retry};
        // Échec passager : cinq nouveaux essais, de plus en plus espacés, puis rendu.
        let delays: Vec<AfterFailure> = (0..6).map(|n| after_failure(SendFate::Retry, n, false)).collect();
        assert_eq!(
            delays,
            [
                Retry { delay: 60, check: false },
                Retry { delay: 120, check: false },
                Retry { delay: 300, check: false },
                Retry { delay: 900, check: false },
                Retry { delay: 1_800, check: false },
                Fail
            ]
        );
        assert_eq!(after_failure(SendFate::Retry, u32::MAX, true), Fail);
        // Refus définitif : jamais refait.
        assert_eq!(after_failure(SendFate::Refused, 0, true), Fail);
        // Incertain : refait, après vérification, seulement chez un service qui range ses copies.
        assert_eq!(after_failure(SendFate::Uncertain, 0, true), Retry { delay: 60, check: true });
        assert_eq!(after_failure(SendFate::Uncertain, 0, false), Fail, "jamais renvoyé à l'aveugle");
    }

    #[test]
    fn be2_verification_avant_un_nouvel_essai() {
        let row = |state, last_error: &str| OutboxRow {
            id: 1,
            account: "a".into(),
            state,
            due_at: 0,
            attempts: 1,
            last_error: last_error.into(),
            data: String::new(),
        };
        assert!(needs_check(&row(OutboxState::Retry, INTERRUPTED)));
        assert!(needs_check(&row(OutboxState::Retry, UNCERTAIN)));
        assert!(!needs_check(&row(OutboxState::Retry, "SMTP : délai dépassé")), "rien n'est parti : pas de vérification");
        assert!(!needs_check(&row(OutboxState::Scheduled, INTERRUPTED)));
        assert_eq!(reason("SMTP : délai dépassé"), "SMTP : délai dépassé");
        assert_ne!(reason(INTERRUPTED), INTERRUPTED, "un code n'est jamais affiché tel quel");
        assert!(unsure_text(INTERRUPTED).contains("Éléments envoyés"));
    }

    #[test]
    fn be1_ecart_lisible_au_journal() {
        assert_eq!(relative(15, 5), "dans 10 s");
        assert_eq!(relative(5, 5), "dans 0 s");
        assert_eq!(relative(5, 8), "en retard de 3 s");
        // Heure aberrante lue dans le cache : pas de débordement.
        assert!(relative(i64::MIN, i64::MAX).starts_with("en retard de "));
    }

    #[test]
    fn be1_retenu_annule_programme_retire() {
        let cache = Mutex::new(Cache::in_memory().expect("cache"));
        let before = now();
        let due = enqueue(&cache, returned("Retenu", Vec::new(), None), Some(Duration::from_secs(10))).expect("déposé");
        assert!(
            (before + 10..=now() + 11).contains(&due),
            "heure d'envoi rendue : dans 10 s, arrondie à la seconde ({due}, depuis {before})"
        );
        assert!(enqueue(&cache, returned("Retenu", Vec::new(), None), None).is_err(), "même clé d'envoi : refusé");
        assert!(lock_cache(&cache).outbox_claim(now()).expect("lu").is_none(), "retenu : ne part pas avant son délai");
        assert!(cancel(&cache, "autre").expect("lu").is_none());
        assert_eq!(cancel(&cache, KEY).expect("lu").map(|m| m.draft.subject).as_deref(), Some("Retenu"));
        assert!(cancel(&cache, KEY).expect("lu").is_none(), "annulé une seule fois");
        // Sans délai : part au premier passage.
        enqueue(&cache, returned("Tout de suite", Vec::new(), None), None).expect("déposé");
        assert!(lock_cache(&cache).outbox_claim(now()).expect("lu").is_some());

        lock_cache(&cache).backup_put("compose-2", "copie").expect("copie");
        let id = schedule(&cache, returned("Programmé", Vec::new(), None), 5_000, "compose-2").expect("programmé");
        assert!(lock_cache(&cache).backups().expect("copies").is_empty(), "gardé par la boîte d'envoi : copie de secours retirée");
        assert_eq!(unschedule(&cache, id).expect("lu").map(|m| m.draft.subject).as_deref(), Some("Programmé"));
        assert!(unschedule(&cache, id).expect("lu").is_none(), "rendu une seule fois");
    }

    #[test]
    fn be1_heure_d_envoi_et_attente_du_fil() {
        assert_eq!(due_after(Duration::ZERO, 10_500), 10, "sans délai : tout de suite");
        assert_eq!(due_after(Duration::from_secs(5), 10_000), 15);
        assert_eq!(due_after(Duration::from_secs(5), 10_001), 16, "jamais avant la fin du délai");
        assert_eq!(due_after(Duration::from_secs(3600), 10_000), 40, "délai ramené au plus long accepté");
        assert_eq!(pause_until(None, 10_000), TICK);
        assert_eq!(pause_until(Some(12), 10_500), Duration::from_millis(1_500));
        assert_eq!(pause_until(Some(5), 10_500), Duration::ZERO, "en retard : tout de suite");
        assert_eq!(pause_until(Some(10_000), 10_500), TICK, "lointain : un passage de contrôle d'ici là");
    }

    // Sans attente réelle : délai nul, ou annulation demandée avant d'attendre
    // (l'attente regarde l'annulation avant de dormir). Les tests ne dépendent
    // donc pas de la vitesse de la machine.

    #[test]
    fn w1_sans_annulation_le_message_part() {
        let held = HeldSends::default();
        let flag = held.hold("k").expect("clé libre");
        assert_eq!(held.wait("k", &flag, Duration::ZERO), Outcome::Send);
        assert!(!held.cancel("k"), "parti : plus annulable");
        assert!(held.hold("k").is_some(), "clé libérée une fois l'envoi réglé");
    }

    #[test]
    fn w1_annule_avant_la_fin_du_delai() {
        let held = HeldSends::default();
        let flag = held.hold("k").expect("clé libre");
        assert!(held.cancel("k"), "annulation acceptée");
        // Délai démesuré : l'attente s'arrête aussitôt, l'envoi est annulé.
        assert_eq!(held.wait("k", &flag, Duration::from_secs(3600)), Outcome::Cancelled);
        assert!(!held.cancel("k"), "retiré de la liste une fois réglé");
    }

    #[test]
    fn w1_annulation_d_un_autre_fil() {
        let held = Arc::new(HeldSends::default());
        let flag = held.hold("k").expect("clé libre");
        let cancelled = {
            let held = Arc::clone(&held);
            std::thread::spawn(move || held.cancel("k")).join().expect("fil d'annulation")
        };
        assert!(cancelled, "annulation acceptée depuis un autre fil");
        assert_eq!(held.wait("k", &flag, MAX_DELAY), Outcome::Cancelled);
    }

    #[test]
    fn w1_cle_inconnue_ou_deja_retenue() {
        let held = HeldSends::default();
        assert!(!held.cancel("inconnue"), "rien à annuler");
        let flag = held.hold("k").expect("clé libre");
        assert!(held.hold("k").is_none(), "même message envoyé deux fois : refusé");
        assert!(held.cancel("k"), "le premier envoi reste annulable");
        assert_eq!(held.wait("k", &flag, Duration::ZERO), Outcome::Cancelled);
    }
}
