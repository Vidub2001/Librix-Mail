//! Mode portable (pensé pour Windows) : un fichier `portable.txt` à côté de
//! l'exécutable, et toutes les données vont dans le dossier `data` voisin —
//! comptes, cache du courrier, stockage du moteur web — au lieu des dossiers
//! de l'utilisateur. Les mots de passe et jetons ne vont pas dans le trousseau
//! du système (lié au PC) mais dans un coffre chiffré par un mot de passe maître
//! (`data/secrets.vault`, voir `secrets.rs`).

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Fichiers dont la présence à côté de l'exécutable active le mode portable.
const MARKERS: [&str; 2] = ["portable.txt", "portable"];

/// Dossier des données en mode portable, `None` en installation normale.
pub(crate) fn data_dir() -> Option<&'static Path> {
    static DIR: OnceLock<Option<PathBuf>> = OnceLock::new();
    DIR.get_or_init(|| {
        let exe = std::env::current_exe().ok()?;
        let dir = exe.parent()?;
        MARKERS.iter().any(|m| dir.join(m).is_file()).then(|| dir.join("data"))
    })
    .as_deref()
}

pub(crate) fn is_portable() -> bool {
    data_dir().is_some()
}

/// Stockage du moteur web (réglages de l'interface) en mode portable.
pub(crate) fn webview_dir() -> Option<PathBuf> {
    data_dir().map(|d| d.join("webview"))
}

/// Notifications de Windows en mode portable (lot RC2).
///
/// Windows n'affiche la notification d'une application de bureau que si son
/// identifiant (`AppUserModelID`) est déclaré : l'installateur le fait avec le
/// raccourci du menu Démarrer ; la version portable n'installe rien, et ses
/// notifications étaient jetées sans un mot (constat d'un utilisateur, décembre
/// 2026). Décision de Fabrice (12 décembre 2026) : déclaration au lancement,
/// dans le registre de l'utilisateur (`HKCU`, sans droits d'administrateur),
/// sous un identifiant à part pour ne pas se mêler à une version installée,
/// retirée à la fermeture.
#[cfg(windows)]
pub(crate) mod notifications {
    use std::path::Path;

    use windows_sys::Win32::System::Registry::{RegDeleteTreeW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};

    /// Identifiant des notifications de la version portable.
    pub(crate) const APP_ID: &str = "fr.librixmail.portable";
    /// Nom montré par Windows au-dessus des notifications.
    const DISPLAY_NAME: &str = "Librix Mail (portable)";
    /// Icône des notifications, écrite dans le dossier `data`.
    const ICON: &[u8] = include_bytes!("../icons/128x128.png");

    fn key() -> Vec<u16> {
        wide(&format!("Software\\Classes\\AppUserModelId\\{APP_ID}"))
    }

    /// Texte terminé par un zéro, pour l'API de Windows.
    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Écrit une valeur texte sous la clé de l'identifiant (créée au besoin).
    fn set_value(name: &str, value: &str) -> Result<(), String> {
        let (key, name, data) = (key(), wide(name), wide(value));
        let bytes = u32::try_from(data.len() * 2).map_err(|_| "valeur trop longue".to_string())?;
        // SAFETY: `key`, `name` et `data` sont terminés par un zéro et vivent
        // pendant tout l'appel ; `bytes` est la taille de `data` en octets, zéro
        // final compris, comme REG_SZ le demande.
        let status = unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), REG_SZ, data.as_ptr().cast(), bytes) };
        if status == 0 {
            Ok(())
        } else {
            Err(format!("registre, code {status}"))
        }
    }

    /// Déclare l'identifiant des notifications (nom et icône) pour cette session.
    pub(crate) fn register(data_dir: &Path) {
        let icon = data_dir.join("notification-icon.png");
        if std::fs::read(&icon).ok().as_deref() != Some(ICON) {
            if let Err(e) = std::fs::write(&icon, ICON) {
                crate::diag::report(&format_args!("icône des notifications impossible à écrire : {e}"));
            }
        }
        let done = set_value("DisplayName", DISPLAY_NAME).and_then(|()| set_value("IconUri", &icon.display().to_string()));
        match done {
            Ok(()) => crate::diag::detail("notifications de la version portable déclarées à Windows"),
            Err(e) => crate::diag::report(&format_args!("notifications de la version portable non déclarées : {e}")),
        }
    }

    /// Retire la déclaration (fermeture de Librix Mail).
    pub(crate) fn unregister() {
        let key = key();
        // SAFETY: `key` est terminée par un zéro et vit pendant tout l'appel ;
        // la clé effacée est celle que `register` a créée, propre à Librix Mail.
        let status = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, key.as_ptr()) };
        // 2 = ERROR_FILE_NOT_FOUND : rien à retirer.
        if status != 0 && status != 2 {
            crate::diag::report(&format_args!("déclaration des notifications non retirée : registre, code {status}"));
        }
    }
}
