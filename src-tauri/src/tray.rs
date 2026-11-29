//! Zone de notification (lot B3) : icône et menu de Librix Mail ; fermer la
//! fenêtre principale la cache au lieu de quitter, si le réglage le demande
//! (par défaut : oui). L'écoute IMAP IDLE, les règles et les rappels, qui
//! tournent dans la fenêtre principale, continuent donc fenêtre fermée.
//!
//! Sous Linux, l'icône est un `StatusNotifierItem` servi par ksni (module
//! `sni`, lot TR) plutôt que par Tauri : dans le Flatpak et le Snap, elle
//! s'enregistre sous le nom unique de la connexion D-Bus, sans réserver de
//! nom (`disable_dbus_name`). Ailleurs, l'icône de Tauri.

use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(not(target_os = "linux"))]
use tauri::menu::{Menu, MenuEvent, MenuItem};
#[cfg(not(target_os = "linux"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Window, WindowEvent};

use crate::windows::MAIN;

#[cfg(target_os = "linux")]
mod sni;

/// Identifiant de l'icône (une seule).
#[cfg(not(target_os = "linux"))]
const TRAY_ID: &str = "main";
/// Événement vers la fenêtre principale : « Nouveau message » choisi dans le menu.
const COMPOSE_EVENT: &str = "tray-compose";

/// Réglage « garder dans la zone de notification » (Paramètres › Général).
static KEEP_IN_TRAY: AtomicBool = AtomicBool::new(true);
/// Icône réellement affichée : sans elle, cacher la fenêtre rendrait
/// l'application invisible et impossible à quitter, donc fermer quitte.
static TRAY_SHOWN: AtomicBool = AtomicBool::new(false);

/// Réglage transmis par l'interface au démarrage et à chaque changement.
pub(crate) fn set_keep(keep: bool) {
    KEEP_IN_TRAY.store(keep, Ordering::Relaxed);
}

/// Crée l'icône ; en cas d'échec (bureau sans zone de notification), fermer
/// la fenêtre quittera l'application comme avant.
pub(crate) fn create(app: &AppHandle) {
    #[cfg(target_os = "linux")]
    let built = sni::create(app);
    #[cfg(not(target_os = "linux"))]
    let built = build(app).map(drop);
    match built {
        Ok(()) => TRAY_SHOWN.store(true, Ordering::Relaxed),
        Err(e) => crate::diag::report(&format_args!("zone de notification indisponible : {e}")),
    }
}

/// Entrées du menu de l'icône, dans l'ordre.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Action {
    Open,
    Compose,
    Quit,
}

impl Action {
    const ALL: [Self; 3] = [Self::Open, Self::Compose, Self::Quit];

    /// Libellé dans la langue choisie (`tr!`).
    fn label(self) -> &'static str {
        match self {
            Self::Open => tr!("Ouvrir Librix Mail"),
            Self::Compose => tr!("Nouveau message"),
            Self::Quit => tr!("Quitter"),
        }
    }

    /// Identifiant de l'entrée dans le menu de Tauri.
    #[cfg(not(target_os = "linux"))]
    fn id(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Compose => "compose",
            Self::Quit => "quit",
        }
    }

    fn run(self, app: &AppHandle) {
        match self {
            Self::Open => show_main(app),
            Self::Compose => {
                show_main(app);
                if let Err(e) = app.emit_to(MAIN, COMPOSE_EVENT, ()) {
                    crate::diag::report(&e);
                }
            }
            Self::Quit => app.exit(0),
        }
    }
}

/// Menu de l'icône, dans la langue choisie (`tr!`).
#[cfg(not(target_os = "linux"))]
fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |action: Action| MenuItem::with_id(app, action.id(), action.label(), true, None::<&str>);
    let [open, compose, quit] = Action::ALL;
    Menu::with_items(app, &[&item(open)?, &item(compose)?, &item(quit)?])
}

/// Langue changée (ou transmise par l'interface au démarrage, après la
/// création de l'icône) : menu refait dans cette langue.
pub(crate) fn relabel(
    #[cfg_attr(target_os = "linux", expect(unused_variables, reason = "l'icône ksni relit ses libellés seule"))] app: &AppHandle,
) {
    #[cfg(target_os = "linux")]
    sni::relabel();
    #[cfg(not(target_os = "linux"))]
    {
        let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
        if let Err(e) = menu(app).and_then(|m| tray.set_menu(Some(m))) {
            crate::diag::report(&e);
        }
    }
}

#[cfg(not(target_os = "linux"))]
fn build(app: &AppHandle) -> tauri::Result<TrayIcon> {
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Librix Mail")
        .menu(&menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| on_menu(app, &event))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)
}

#[cfg(not(target_os = "linux"))]
fn on_menu(app: &AppHandle, event: &MenuEvent) {
    if let Some(action) = Action::ALL.into_iter().find(|a| a.id() == event.id().as_ref()) {
        action.run(app);
    }
}

/// Montre la fenêtre principale, cachée ou réduite, au premier plan.
pub(crate) fn show_main(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    for step in [window.show(), window.unminimize(), window.set_focus()] {
        if let Err(e) = step {
            crate::diag::report(&e);
        }
    }
}

/// Fermeture de la fenêtre principale : cachée au lieu d'être fermée quand le
/// réglage le demande et que l'icône est là. Les autres fenêtres se ferment
/// normalement, et ce qui leur avait été confié est oublié.
pub(crate) fn on_window_event(window: &Window, event: &WindowEvent) {
    match event {
        WindowEvent::CloseRequested { api, .. }
            if window.label() == MAIN && KEEP_IN_TRAY.load(Ordering::Relaxed) && TRAY_SHOWN.load(Ordering::Relaxed) =>
        {
            api.prevent_close();
            if let Err(e) = window.hide() {
                crate::diag::report(&e);
            }
        }
        WindowEvent::Destroyed => crate::windows::forget(window.label()),
        _ => {}
    }
}
