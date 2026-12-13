//! Nouveaux messages en temps réel : pour chaque compte, une connexion dédiée
//! reste en écoute IMAP IDLE (RFC 2177) sur la boîte de réception.
//!
//! À chaque changement signalé par le serveur, événement `mail-changed` vers
//! l'interface : elle resynchronise l'affichage, fait passer les règles, puis
//! annonce les nouveaux messages restés dans la boîte (lot B4 : plus de
//! notification ici, avant les règles, pour un message qu'elles suppriment).
//!
//! La connexion se rétablit seule après une coupure ou une mise en veille.
//! Un serveur sans IDLE garde la synchronisation périodique de l'interface.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::config::AccountConfig;
use crate::transport;

/// IDLE est renouvelé régulièrement : la RFC demande moins de 29 minutes, et
/// certains routeurs coupent plus tôt une connexion silencieuse.
const RENEW: Duration = Duration::from_mins(9);
/// Attentes avant une nouvelle tentative de connexion, de plus en plus longues
/// (audit B15) : 1, 2, 5 et 15 minutes, puis toutes les 30 minutes.
const RETRY: [Duration; 5] =
    [Duration::from_mins(1), Duration::from_mins(2), Duration::from_mins(5), Duration::from_mins(15), Duration::from_mins(30)];

/// Attente après `failures` échecs de suite (1 au premier).
fn retry_after(failures: usize) -> Duration {
    RETRY[failures.saturating_sub(1).min(RETRY.len() - 1)]
}

pub(crate) const EVENT: &str = "mail-changed";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MailChanged {
    pub account_id: String,
    pub folder_id: String,
}

/// Fils d'écoute en cours, un par compte.
pub struct Watchers {
    app: AppHandle,
    running: HashMap<String, Arc<AtomicBool>>,
}

impl std::fmt::Debug for Watchers {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let mut accounts: Vec<&String> = self.running.keys().collect();
        accounts.sort();
        f.debug_struct("Watchers").field("accounts", &accounts).finish_non_exhaustive()
    }
}

impl Watchers {
    pub fn new(app: AppHandle) -> Self {
        Self { app, running: HashMap::new() }
    }

    /// Démarre (ou redémarre) l'écoute d'un compte.
    pub fn start(&mut self, config: AccountConfig) {
        self.stop(&config.id);
        let stop = Arc::new(AtomicBool::new(false));
        self.running.insert(config.id.clone(), Arc::clone(&stop));
        let app = self.app.clone();
        let spawned = thread::Builder::new().name(format!("idle-{}", config.id)).spawn(move || watch(&app, &config, &stop));
        if let Err(e) = spawned {
            crate::diag::report(&format_args!("écoute impossible à démarrer : {e}"));
        }
    }

    /// Arrête l'écoute d'un compte (effectif au plus tard à la fin du délai de lecture).
    pub fn stop(&mut self, account_id: &str) {
        if let Some(flag) = self.running.remove(account_id) {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

fn stopped(stop: &AtomicBool) -> bool {
    stop.load(Ordering::Relaxed)
}

fn pause(stop: &AtomicBool, duration: Duration) {
    let tick = Duration::from_millis(500);
    let mut waited = Duration::ZERO;
    while waited < duration && !stopped(stop) {
        thread::sleep(tick);
        waited += tick;
    }
}

fn watch(app: &AppHandle, config: &AccountConfig, stop: &AtomicBool) {
    let folder_id = format!("{}:INBOX", config.id);
    let mut failures = 0usize;
    while !stopped(stop) {
        let mut session = match transport::open_imap(&config.imap) {
            Ok((session, _)) => session,
            Err(e) => {
                crate::diag::report(&format_args!("écoute de « {} » impossible : {e}", config.name));
                // Identification refusée : l'écoute s'arrête jusqu'à ce que le compte
                // soit modifié ou reconnecté (il est alors relancé), plutôt que de
                // multiplier les refus, que certains hébergeurs punissent (audit B15).
                if transport::login_refused() {
                    return;
                }
                failures += 1;
                pause(stop, retry_after(failures));
                continue;
            }
        };
        if !session.has_capability("IDLE") {
            crate::diag::report(&format_args!("« {} » ne propose pas IMAP IDLE ; synchronisation périodique seulement", config.name));
            let _ = session.logout();
            return;
        }
        if let Err(e) = session.select("INBOX") {
            crate::diag::report(&format_args!("« {} » : {e}", config.name));
            let _ = session.logout();
            failures += 1;
            pause(stop, retry_after(failures));
            continue;
        }

        loop {
            if stopped(stop) {
                let _ = session.logout();
                return;
            }
            match session.idle(RENEW, || !stopped(stop)) {
                // Délai atteint : IDLE est simplement relancé.
                Ok(false) => failures = 0,
                Ok(true) => {
                    failures = 0;
                    let event = MailChanged { account_id: config.id.clone(), folder_id: folder_id.clone() };
                    if let Err(e) = app.emit(EVENT, event) {
                        crate::diag::report(&e);
                    }
                }
                Err(e) => {
                    crate::diag::report(&format_args!("écoute de « {} » interrompue : {e}", config.name));
                    break; // reconnexion
                }
            }
        }
        pause(stop, Duration::from_secs(5));
    }
}

/// Texte d'une notification (relecture S5). Il vient d'un mail (objet,
/// nom du compte) et les serveurs de notification l'interprètent comme du
/// balisage : il est échappé (pas de lien `<a>` cliquable). Le titre est du
/// texte brut selon la norme : l'échapper afficherait `&amp;`.
pub(crate) fn notification_body(body: &str) -> String {
    body.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// Notification « nouveaux messages » encore affichée pour un compte (lots
/// M1 et P) : le nombre de messages qu'elle annonce, et sous Linux
/// l'identifiant que le serveur de notifications lui a donné.
#[cfg(any(target_os = "linux", windows))]
#[derive(Debug, Clone, Copy)]
struct Open {
    count: u32,
    #[cfg(target_os = "linux")]
    id: u32,
}

/// Notifications « nouveaux messages » affichées, par compte.
#[cfg(any(target_os = "linux", windows))]
static OPEN: std::sync::LazyLock<std::sync::Mutex<HashMap<String, Open>>> = std::sync::LazyLock::new(Default::default);

/// Icône et catégorie freedesktop des notifications « nouveaux messages » ;
/// sans objet sous Windows, dont les notifications n'en portent pas.
#[cfg(not(windows))]
const MAIL_ICON: &str = "mail-unread";
#[cfg(not(windows))]
const MAIL_CATEGORY: &str = "email.arrived";

/// Ce qu'un clic sur une notification ouvre (lot IF7). L'interface le donne
/// avec la notification et le reçoit tel quel, dans l'événement
/// `notification-opened`, quand l'utilisateur clique dessus.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum Target {
    /// Un message, dans son dossier.
    Message { id: mail_core::MessageId, folder: String },
    /// La boîte de réception d'un compte.
    Inbox { account: String },
    /// L'agenda, sur un jour (millisecondes depuis 1970).
    Day { day: i64 },
    /// La fenêtre principale, sans rien y changer.
    Window,
}

/// Événement envoyé à l'interface au clic sur une notification ; sa charge
/// est la cible ([`Target`]) de la notification.
#[cfg(any(target_os = "linux", windows))]
const OPENED_EVENT: &str = "notification-opened";

/// Clic sur une notification : fenêtre principale au premier plan, puis la
/// cible envoyée à l'interface, qui s'y rend.
#[cfg(any(target_os = "linux", windows))]
fn open_target(app: &AppHandle, target: Target) {
    crate::tray::show_main(app);
    if let Err(e) = app.emit(OPENED_EVENT, target) {
        crate::diag::report(&e);
    }
}

/// Nouveaux messages d'un compte, à annoncer (lots M1 et P).
#[derive(Debug, Clone, Copy)]
pub(crate) struct Arrivals<'a> {
    /// Compte : une notification par compte.
    pub account: &'a str,
    /// Messages arrivés depuis l'annonce précédente.
    pub added: u32,
    /// Titre et texte pour un message seul : expéditeur ; objet et compte.
    pub summary: &'a str,
    pub body: &'a str,
    /// Nom du compte, texte de la notification de plusieurs messages.
    pub account_name: &'a str,
    /// Ce qu'ouvre un clic quand la notification annonce un message seul.
    pub single: &'a Target,
}

/// Ce qu'ouvre un clic sur une notification qui annonce `total` messages :
/// le message seul, ou la boîte de réception du compte.
pub(crate) fn arrival_target(total: u32, a: &Arrivals<'_>) -> Target {
    if total <= 1 {
        a.single.clone()
    } else {
        Target::Inbox { account: a.account.to_owned() }
    }
}

/// Titre et texte d'une notification qui annonce `total` messages : ceux du
/// message seul, ou leur nombre.
pub(crate) fn arrival_text(total: u32, a: &Arrivals<'_>) -> (String, String) {
    if total <= 1 {
        (a.summary.to_owned(), a.body.to_owned())
    } else {
        (tr!("{n} nouveaux messages", n = total), a.account_name.to_owned())
    }
}

/// Notifications du bureau sous Linux par D-Bus (`org.freedesktop.Notifications`,
/// lot PK1), en installation classique comme dans Flatpak et Snap, où
/// `notify-send` n'existe pas.
#[cfg(target_os = "linux")]
mod freedesktop {
    use std::collections::{HashMap, VecDeque};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Mutex, OnceLock, PoisonError};
    use std::thread;

    use tauri::AppHandle;
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::Value;

    use super::{notification_body, open_target, Target, OPEN};

    const DESTINATION: &str = "org.freedesktop.Notifications";
    const PATH: &str = "/org/freedesktop/Notifications";
    const INTERFACE: &str = "org.freedesktop.Notifications";
    const APP_NAME: &str = "Librix Mail";
    /// Durée d'affichage : celle que choisit le serveur de notifications.
    const SERVER_TIMEOUT: i32 = -1;

    /// Proxy du serveur de notifications, sur une connexion au bus de
    /// session ouverte au premier usage et gardée. Oublié après un échec :
    /// la notification suivante rouvre la connexion (bus redémarré…).
    static PROXY: Mutex<Option<Proxy<'static>>> = Mutex::new(None);
    /// Fil d'écoute des fermetures en marche ; remis à `false` quand il
    /// s'arrête ou n'a pas pu démarrer, pour être relancé.
    static WATCHING: AtomicBool = AtomicBool::new(false);
    /// De même pour le fil d'écoute des clics (lot IF7).
    static WATCHING_CLICKS: AtomicBool = AtomicBool::new(false);
    /// Action par défaut d'une notification : celle d'un clic sur elle
    /// (nom fixé par la spécification freedesktop).
    const DEFAULT_ACTION: &str = "default";
    /// Ce qu'ouvre chaque notification montrée, avec son identifiant, de la
    /// plus ancienne à la plus récente. Gardé après la fermeture : le serveur
    /// ferme la notification au clic, et rien ne garantit que le clic soit
    /// traité avant. Borné à [`KEPT_TARGETS`].
    static TARGETS: Mutex<VecDeque<(u32, Target)>> = Mutex::new(VecDeque::new());
    /// Nombre de notifications dont la cible est gardée ; les plus anciennes
    /// sont oubliées au-delà. Largement plus que ce qu'un bureau affiche.
    const KEPT_TARGETS: usize = 64;
    /// Application, pour montrer la fenêtre et prévenir l'interface au clic.
    static APP: OnceLock<AppHandle> = OnceLock::new();

    /// Une notification à montrer.
    #[derive(Debug, Clone, Copy)]
    pub(super) struct Note<'a> {
        pub summary: &'a str,
        pub body: &'a str,
        /// Nom d'icône freedesktop.
        pub icon: &'a str,
        /// Catégorie freedesktop (`email.arrived`…).
        pub category: &'a str,
        /// Ce qu'ouvre un clic sur la notification.
        pub target: &'a Target,
    }

    fn new_proxy(connection: &Connection) -> zbus::Result<Proxy<'static>> {
        Proxy::new(connection, DESTINATION, PATH, INTERFACE)
    }

    /// Proxy gardé, ou nouveau sur une nouvelle connexion.
    fn proxy() -> zbus::Result<Proxy<'static>> {
        let mut slot = PROXY.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(proxy) = slot.as_ref() {
            return Ok(proxy.clone());
        }
        let proxy = new_proxy(&Connection::session()?)?;
        *slot = Some(proxy.clone());
        Ok(proxy)
    }

    /// Oublie le proxy gardé après une erreur du bus.
    fn drop_proxy() {
        *PROXY.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }

    /// Montre la notification, ou remplace celle qui porte l'identifiant
    /// `replaces` (0 : nouvelle) ; rend l'identifiant donné par le serveur.
    /// Le lanceur du paquet (`desktop-entry`) fait rattacher la notification
    /// à l'application : GNOME les empile sous elle (lot M1).
    ///
    /// Un clic sur la notification (action par défaut, lot IF7) montre la
    /// fenêtre principale et envoie `note.target` à l'interface.
    pub(super) fn show(app: &AppHandle, note: Note<'_>, replaces: u32) -> zbus::Result<u32> {
        let proxy = proxy()?;
        if APP.get().is_none() {
            // Déjà posée par un autre fil entre-temps : la même application, rien à faire.
            let _ = APP.set(app.clone());
        }
        watch_closed(&proxy);
        watch_clicks(&proxy);
        let entry = crate::packaging::Packaging::current().desktop_entry();
        let hints: HashMap<&str, Value<'_>> =
            HashMap::from([("desktop-entry", Value::from(entry.as_str())), ("category", Value::from(note.category))]);
        // Paires « identifiant, libellé » ; le libellé de l'action par défaut n'est pas affiché par tous les bureaux.
        let actions: Vec<&str> = vec![DEFAULT_ACTION, tr!("Ouvrir")];
        let body = notification_body(note.body);
        let shown: zbus::Result<u32> =
            proxy.call("Notify", &(APP_NAME, replaces, note.icon, note.summary, body.as_str(), actions, hints, SERVER_TIMEOUT));
        match &shown {
            Ok(id) => remember(*id, note.target.clone()),
            Err(_) => drop_proxy(),
        }
        shown
    }

    /// Retient ce qu'ouvre la notification `id` (remplacée : sa nouvelle
    /// cible) ; oublie les plus anciennes au-delà de [`KEPT_TARGETS`]. L'ordre
    /// est celui des notifications, pas des identifiants : un serveur de
    /// notifications relancé les redonne depuis le début.
    fn remember(id: u32, target: Target) {
        let mut targets = TARGETS.lock().unwrap_or_else(PoisonError::into_inner);
        remember_in(&mut targets, id, target);
    }

    fn remember_in(targets: &mut VecDeque<(u32, Target)>, id: u32, target: Target) {
        targets.retain(|(known, _)| *known != id);
        targets.push_back((id, target));
        while targets.len() > KEPT_TARGETS {
            targets.pop_front();
        }
    }

    /// Retire et rend la cible de la notification `id`, si elle est connue.
    fn take_from(targets: &mut VecDeque<(u32, Target)>, id: u32) -> Option<Target> {
        let at = targets.iter().position(|(known, _)| *known == id)?;
        targets.remove(at).map(|(_, target)| target)
    }

    /// Oublie et rend la cible de la notification `id`.
    fn take(id: u32) -> Option<Target> {
        take_from(&mut TARGETS.lock().unwrap_or_else(PoisonError::into_inner), id)
    }

    /// Ferme la notification `id` (message lu, lot IF7). Le serveur signale
    /// alors sa fermeture, comme pour une notification effacée à la main.
    pub(super) fn close(id: u32) -> zbus::Result<()> {
        let proxy = proxy()?;
        let closed: zbus::Result<()> = proxy.call("CloseNotification", &(id,));
        if closed.is_err() {
            drop_proxy();
        }
        take(id);
        closed
    }

    /// Suit les clics sur les notifications (signal `ActionInvoked`) sur un
    /// fil à part, comme [`watch_closed`] suit les fermetures.
    fn watch_clicks(proxy: &Proxy<'static>) {
        if WATCHING_CLICKS.swap(true, Ordering::AcqRel) {
            return;
        }
        let signals = match proxy.receive_signal("ActionInvoked") {
            Ok(signals) => signals,
            Err(e) => {
                WATCHING_CLICKS.store(false, Ordering::Release);
                crate::diag::report(&format_args!("clics sur les notifications non suivis : {e}"));
                return;
            }
        };
        thread::spawn(move || {
            for message in signals {
                let Ok((id, action)) = message.body().deserialize::<(u32, String)>() else { continue };
                if action == DEFAULT_ACTION {
                    opened(id);
                }
            }
            // Connexion fermée : nouvel abonnement à la prochaine notification.
            drop_proxy();
            WATCHING_CLICKS.store(false, Ordering::Release);
        });
    }

    /// Clic sur la notification `id` : fenêtre principale au premier plan,
    /// puis sa cible envoyée à l'interface. Rien pour une notification
    /// inconnue (d'une autre application, ou trop ancienne).
    fn opened(id: u32) {
        let (Some(target), Some(app)) = (take(id), APP.get()) else { return };
        open_target(app, target);
    }

    /// Suit la fermeture des notifications (effacée, ou ouverte d'un clic)
    /// sur un fil à part : la notification fermée d'un compte est oubliée,
    /// la suivante repart de zéro. Un seul fil à la fois ; relancé à la
    /// notification suivante s'il s'arrête (connexion fermée) ou n'a pas pu
    /// s'abonner.
    fn watch_closed(proxy: &Proxy<'static>) {
        if WATCHING.swap(true, Ordering::AcqRel) {
            return;
        }
        let signals = match proxy.receive_signal("NotificationClosed") {
            Ok(signals) => signals,
            Err(e) => {
                WATCHING.store(false, Ordering::Release);
                crate::diag::report(&format_args!("fermeture des notifications non suivie : {e}"));
                return;
            }
        };
        thread::spawn(move || {
            for message in signals {
                if let Ok((id, _reason)) = message.body().deserialize::<(u32, u32)>() {
                    forget(id);
                }
            }
            // Connexion fermée : nouvelle connexion et nouvel abonnement à
            // la prochaine notification.
            drop_proxy();
            WATCHING.store(false, Ordering::Release);
        });
    }

    /// Oublie la notification `id`, quel que soit son compte.
    fn forget(id: u32) {
        if let Ok(mut open) = OPEN.lock() {
            open.retain(|_, o| o.id != id);
        }
    }

    #[cfg(test)]
    mod tests {
        use std::collections::VecDeque;

        use super::{remember_in, take_from, Target, KEPT_TARGETS};

        fn inbox(account: &str) -> Target {
            Target::Inbox { account: account.to_owned() }
        }

        #[test]
        fn if7_cible_retenue_remplacee_puis_rendue_une_fois() {
            let mut targets = VecDeque::new();
            remember_in(&mut targets, 7, inbox("perso"));
            remember_in(&mut targets, 8, Target::Window);
            // Notification 7 remplacée : sa nouvelle cible, une seule entrée.
            remember_in(&mut targets, 7, inbox("pro"));
            assert_eq!(targets.len(), 2);
            assert_eq!(take_from(&mut targets, 7), Some(inbox("pro")));
            assert_eq!(take_from(&mut targets, 7), None, "rendue une seule fois");
            assert_eq!(take_from(&mut targets, 99), None, "notification d'une autre application");
        }

        #[test]
        fn if7_cibles_bornees_les_plus_anciennes_oubliees() {
            let mut targets = VecDeque::new();
            let kept = u32::try_from(KEPT_TARGETS).expect("borne petite");
            // Serveur relancé : les identifiants repartent de 1 après 1000.
            remember_in(&mut targets, 1000, Target::Window);
            for id in 1..=kept {
                remember_in(&mut targets, id, Target::Window);
            }
            assert_eq!(targets.len(), KEPT_TARGETS);
            assert_eq!(take_from(&mut targets, 1000), None, "la plus ancienne, pas le plus petit identifiant");
            assert_eq!(take_from(&mut targets, 1), Some(Target::Window));
        }
    }
}

/// Notification par le module de notifications de Tauri (hors Linux) : un
/// clic dessus n'est pas suivi. Sous Windows, secours quand la notification
/// à étiquette échoue.
#[cfg(not(target_os = "linux"))]
fn plugin_notify(app: &AppHandle, summary: &str, body: &str) {
    use tauri_plugin_notification::NotificationExt;
    if let Err(e) = app.notification().builder().title(summary).body(body).show() {
        crate::diag::report(&format_args!("notification impossible : {e}"));
    }
}

/// Notification du bureau : D-Bus sous Linux, notification à étiquette sous
/// Windows, module de notifications de Tauri ailleurs (macOS). `icon` et
/// `category` : noms freedesktop (Linux).
///
/// `target` : ce qu'ouvre un clic sur la notification (Linux et Windows, lot IF7).
pub(crate) fn desktop_notify(app: &AppHandle, summary: &str, body: &str, icon: &str, category: &str, target: &Target) {
    // Journal (lot RC2), mode détaillé : le titre seul, jamais le texte.
    crate::diag::detail(&format_args!("notification : {summary}"));
    #[cfg(target_os = "linux")]
    {
        let note = freedesktop::Note { summary, body, icon, category, target };
        if let Err(e) = freedesktop::show(app, note, 0) {
            crate::diag::report(&format_args!("notification impossible : {e}"));
        }
    }
    #[cfg(windows)]
    {
        let _ = (icon, category);
        let aumid = notification_id(app);
        // Même texte, même étiquette : une notification répétée remplace la précédente.
        let tag = windows_toast::tag_of(&format!("{summary}\n{body}"));
        let group = windows_toast::OTHER_GROUP;
        let toast = windows_toast::Toast { aumid: &aumid, group, tag: &tag, title: summary, body, target };
        if let Err(e) = windows_toast::show(app, toast) {
            crate::diag::report(&format_args!("notification à étiquette impossible : {e}"));
            plugin_notify(app, summary, body);
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = (icon, category, target);
        plugin_notify(app, summary, body);
    }
}

/// Annonce des nouveaux messages d'un compte : une seule notification par
/// compte, remplacée tant qu'elle reste affichée et qui additionne les
/// messages (« 3 nouveaux messages ») ; une fois fermée, la suivante repart
/// de zéro (lots M1 et P). Linux : identifiant du serveur de notifications,
/// oublié à la fermeture ; Windows : notification à étiquette, retrouvée
/// dans le centre de notifications ; ailleurs, une notification par annonce.
pub(crate) fn notify_arrivals(app: &AppHandle, a: &Arrivals<'_>) {
    // Journal (lot RC2), mode détaillé : ni expéditeur ni objet.
    crate::diag::detail(&format_args!("annonce de {} nouveau(x) message(s) pour {}", a.added, a.account));
    #[cfg(target_os = "linux")]
    {
        let open = OPEN.lock().ok().and_then(|o| o.get(a.account).copied());
        let total = open.map_or(0, |o| o.count).saturating_add(a.added);
        let (summary, body) = arrival_text(total, a);
        let target = arrival_target(total, a);
        let note = freedesktop::Note { summary: &summary, body: &body, icon: MAIL_ICON, category: MAIL_CATEGORY, target: &target };
        match freedesktop::show(app, note, open.map_or(0, |o| o.id)) {
            Ok(id) => {
                if let Ok(mut map) = OPEN.lock() {
                    map.insert(a.account.to_owned(), Open { count: total, id });
                }
            }
            Err(e) => crate::diag::report(&format_args!("notification impossible : {e}")),
        }
    }
    #[cfg(windows)]
    {
        let aumid = notification_id(app);
        let tag = windows_toast::tag_of(a.account);
        // Notification effacée du centre : le compte repart de zéro.
        let shown = windows_toast::is_shown(&aumid, &tag);
        let before = if shown { OPEN.lock().ok().and_then(|o| o.get(a.account).map(|o| o.count)) } else { None };
        let total = before.unwrap_or(0).saturating_add(a.added);
        let (summary, body) = arrival_text(total, a);
        let target = arrival_target(total, a);
        let group = windows_toast::MAIL_GROUP;
        let toast = windows_toast::Toast { aumid: &aumid, group, tag: &tag, title: &summary, body: &body, target: &target };
        match windows_toast::show(app, toast) {
            Ok(()) => {
                if let Ok(mut map) = OPEN.lock() {
                    map.insert(a.account.to_owned(), Open { count: total });
                }
            }
            Err(e) => {
                crate::diag::report(&format_args!("notification remplaçable impossible : {e}"));
                plugin_notify(app, &summary, &body);
            }
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let (summary, body) = arrival_text(a.added, a);
        desktop_notify(app, &summary, &body, MAIL_ICON, MAIL_CATEGORY, &arrival_target(a.added, a));
    }
}

/// Retire la notification « nouveaux messages » d'un compte dont les messages
/// annoncés sont lus, supprimés ou déplacés (lot IF7). Linux et Windows ;
/// rien si le compte n'a pas de notification affichée.
pub(crate) fn dismiss_arrivals(app: &AppHandle, account: &str) {
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        let Some(open) = OPEN.lock().ok().and_then(|mut o| o.remove(account)) else { return };
        if let Err(e) = freedesktop::close(open.id) {
            crate::diag::report(&format_args!("notification non retirée : {e}"));
        }
    }
    #[cfg(windows)]
    {
        if OPEN.lock().ok().and_then(|mut o| o.remove(account)).is_none() {
            return;
        }
        let aumid = notification_id(app);
        if let Err(e) = windows_toast::remove(&aumid, &windows_toast::tag_of(account)) {
            crate::diag::report(&format_args!("notification non retirée : {e}"));
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = (app, account);
    }
}

/// Notifications Windows à étiquette (lot P) : une notification de même
/// étiquette et de même groupe remplace la précédente dans le centre de
/// notifications, au lieu de s'y ajouter.
/// Identifiant des notifications auprès de Windows : celui de l'application
/// installée, ou celui que la version portable déclare au lancement (lot RC2).
#[cfg(windows)]
fn notification_id(app: &AppHandle) -> String {
    if crate::portable::is_portable() {
        crate::portable::notifications::APP_ID.to_string()
    } else {
        app.config().identifier.clone()
    }
}

#[cfg(windows)]
mod windows_toast {
    use std::fmt::Write as _;

    use tauri::AppHandle;
    use windows::core::{IInspectable, HSTRING};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Foundation::TypedEventHandler;
    use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

    use super::{open_target, Target};

    /// Groupe des notifications « nouveaux messages ».
    pub(super) const MAIL_GROUP: &str = "nouveaux-messages";
    /// Groupe des autres notifications : rappels, invitations, envoi échoué (lot IF7).
    pub(super) const OTHER_GROUP: &str = "divers";

    /// Une notification à montrer.
    #[derive(Debug, Clone, Copy)]
    pub(super) struct Toast<'a> {
        /// Identifiant de l'application auprès de Windows.
        pub aumid: &'a str,
        /// Groupe et étiquette : une notification de même groupe et de même
        /// étiquette remplace la précédente.
        pub group: &'a str,
        pub tag: &'a str,
        pub title: &'a str,
        pub body: &'a str,
        /// Ce qu'ouvre un clic sur la notification.
        pub target: &'a Target,
    }

    /// Étiquette d'un compte : courte (Windows en accepte 64 caractères au
    /// plus) et stable, tirée de son identifiant.
    pub(super) fn tag_of(account: &str) -> String {
        let hash = account.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x100_0000_01b3));
        format!("compte-{hash:016x}")
    }

    fn escape(s: &str) -> String {
        s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
    }

    /// Fil sans environnement `WinRT` (tâche de fond) : préparé une fois.
    fn init_winrt() {
        // Déjà prêt, ou prêt dans un autre mode : l'appel suivant le dira.
        // SAFETY: RoInitialize prépare WinRT pour le fil courant, sans précondition ;
        // un fil déjà initialisé rend une erreur, ignorée.
        let _ = unsafe { windows::Win32::System::WinRT::RoInitialize(windows::Win32::System::WinRT::RO_INIT_MULTITHREADED) };
    }

    /// La notification de cette étiquette est-elle encore dans le centre de notifications ?
    pub(super) fn is_shown(aumid: &str, tag: &str) -> bool {
        init_winrt();
        let Ok(history) = ToastNotificationManager::History() else { return false };
        let Ok(list) = history.GetHistoryWithId(&HSTRING::from(aumid)) else { return false };
        list.into_iter().any(|t| t.Tag().is_ok_and(|x| x == tag) && t.Group().is_ok_and(|g| g == MAIL_GROUP))
    }

    /// Montre (ou remplace) la notification de ce groupe et de cette
    /// étiquette. Un clic dessus (lot IF7) montre la fenêtre principale et
    /// envoie `toast.target` à l'interface, tant que l'application tourne.
    pub(super) fn show(app: &AppHandle, toast: Toast<'_>) -> windows::core::Result<()> {
        init_winrt();
        let mut xml = format!("<toast><visual><binding template=\"ToastGeneric\"><text>{}</text>", escape(toast.title));
        for line in toast.body.lines().take(2) {
            let _ = write!(xml, "<text>{}</text>", escape(line));
        }
        xml.push_str("</binding></visual></toast>");
        let doc = XmlDocument::new()?;
        doc.LoadXml(&HSTRING::from(xml))?;
        let notification = ToastNotification::CreateToastNotification(&doc)?;
        notification.SetTag(&HSTRING::from(toast.tag))?;
        notification.SetGroup(&HSTRING::from(toast.group))?;
        let (app, target) = (app.clone(), toast.target.clone());
        notification.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(move |_, _| {
            open_target(&app, target.clone());
            Ok(())
        }))?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(toast.aumid))?.Show(&notification)
    }

    /// Retire du centre de notifications la notification « nouveaux
    /// messages » de cette étiquette (messages lus, lot IF7).
    pub(super) fn remove(aumid: &str, tag: &str) -> windows::core::Result<()> {
        init_winrt();
        let history = ToastNotificationManager::History()?;
        history.RemoveGroupedTagWithId(&HSTRING::from(tag), &HSTRING::from(MAIL_GROUP), &HSTRING::from(aumid))
    }

    #[cfg(test)]
    mod tests {
        #[test]
        fn p_etiquette_courte_et_stable() {
            let tag = super::tag_of("compte-très-long-0123456789-0123456789-0123456789-0123456789");
            assert_eq!(tag, super::tag_of("compte-très-long-0123456789-0123456789-0123456789-0123456789"), "stable");
            assert!(tag.len() <= 64, "{tag}");
            assert_ne!(super::tag_of("a"), super::tag_of("b"));
            assert_eq!(super::escape("<a & \"b\">"), "&lt;a &amp; &quot;b&quot;&gt;");
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn p_texte_d_un_message_puis_du_nombre() {
        let single = super::Target::Window;
        let (summary, body) = ("Alice", "Réunion\nPerso");
        let a = super::Arrivals { account: "a", added: 1, summary, body, account_name: "Perso", single: &single };
        assert_eq!(super::arrival_text(1, &a), ("Alice".to_owned(), "Réunion\nPerso".to_owned()));
        let (summary, body) = super::arrival_text(3, &a);
        assert!(summary.starts_with('3'), "{summary}");
        assert_eq!(body, "Perso");
    }

    #[test]
    fn if7_clic_sur_un_message_seul_puis_sur_la_boite_du_compte() {
        use super::Target;
        let single = Target::Message { id: 42, folder: "perso:INBOX".to_owned() };
        let a = super::Arrivals { account: "perso", added: 1, summary: "A", body: "B", account_name: "Perso", single: &single };
        assert_eq!(super::arrival_target(1, &a), single);
        assert_eq!(super::arrival_target(3, &a), Target::Inbox { account: "perso".to_owned() });
    }

    #[test]
    fn if7_cible_telle_que_l_interface_l_ecrit() {
        use super::Target;
        let read = |json: &str| serde_json::from_str::<Target>(json).expect("cible lisible");
        let written = |target: &Target| serde_json::to_string(target).expect("cible en JSON");
        let message = read(r#"{"kind":"message","id":42,"folder":"perso:INBOX"}"#);
        assert_eq!(message, Target::Message { id: 42, folder: "perso:INBOX".to_owned() });
        assert_eq!(read(r#"{"kind":"day","day":1796774400000}"#), Target::Day { day: 1_796_774_400_000 });
        assert_eq!(written(&Target::Inbox { account: "pro".to_owned() }), r#"{"kind":"inbox","account":"pro"}"#);
        assert_eq!(written(&Target::Window), r#"{"kind":"window"}"#);
    }

    #[test]
    fn b15_attente_croissante_avant_de_recommencer() {
        use std::time::Duration;
        assert_eq!(super::retry_after(1), Duration::from_mins(1));
        assert_eq!(super::retry_after(2), Duration::from_mins(2));
        assert_eq!(super::retry_after(4), Duration::from_mins(15));
        assert_eq!(super::retry_after(5), Duration::from_mins(30));
        assert_eq!(super::retry_after(500), Duration::from_mins(30), "plafond");
        assert_eq!(super::retry_after(0), Duration::from_mins(1));
    }

    #[test]
    fn texte_de_notification_echappe() {
        let body = super::notification_body("<a href=\"https://x\">Vérifiez</a> & co");
        assert_eq!(body, "&lt;a href=\"https://x\"&gt;Vérifiez&lt;/a&gt; &amp; co");
    }
}
