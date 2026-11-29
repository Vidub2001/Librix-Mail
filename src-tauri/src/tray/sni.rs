//! Icône de la zone de notification sous Linux (lot TR) : `StatusNotifierItem`
//! servi par ksni, le même que celui qu'utilisait tray-icon, mais appelé
//! directement pour pouvoir se passer de nom D-Bus dans un bac à sable.
//!
//! Hors bac à sable, l'icône réserve `org.kde.StatusNotifierItem-<pid>-<n>`
//! comme le demande la spécification. Dans le Flatpak et le Snap, elle
//! s'enregistre sous le nom unique de la connexion (`disable_dbus_name`) :
//! aucune permission `--own-name`, et pas de collision entre deux paquets
//! dont le processus porte le même numéro dans leur bac à sable.

use std::sync::OnceLock;

use ksni::blocking::{Handle, TrayMethods};
use ksni::menu::StandardItem;
use ksni::{Icon, MenuItem, ToolTip};
use tauri::AppHandle;

use super::Action;
use crate::packaging::Packaging;

/// Identifiant de l'application pour la zone de notification.
const TRAY_ID: &str = "librixmail";

/// Icône en service, pour refaire son menu au changement de langue.
static TRAY: OnceLock<Handle<LibrixTray>> = OnceLock::new();

/// L'icône : de quoi agir sur l'application, et son image toute prête.
#[derive(Debug)]
struct LibrixTray {
    app: AppHandle,
    pixmap: Vec<Icon>,
}

impl ksni::Tray for LibrixTray {
    fn id(&self) -> String {
        TRAY_ID.to_owned()
    }

    fn title(&self) -> String {
        "Librix Mail".to_owned()
    }

    fn icon_pixmap(&self) -> Vec<Icon> {
        self.pixmap.clone()
    }

    fn tool_tip(&self) -> ToolTip {
        ToolTip { title: "Librix Mail".to_owned(), ..ToolTip::default() }
    }

    /// Clic gauche : la fenêtre principale, comme le menu « Ouvrir ».
    fn activate(&mut self, _x: i32, _y: i32) {
        Action::Open.run(&self.app);
    }

    /// Menu relu à chaque affichage et à chaque mise à jour (`relabel`) :
    /// libellés dans la langue choisie.
    fn menu(&self) -> Vec<MenuItem<Self>> {
        Action::ALL
            .into_iter()
            .map(|action| {
                StandardItem {
                    label: action.label().to_owned(),
                    activate: Box::new(move |tray: &mut Self| action.run(&tray.app)),
                    ..StandardItem::default()
                }
                .into()
            })
            .collect()
    }
}

/// Crée l'icône ; erreur si aucune zone de notification ne répond (GNOME
/// sans l'extension `AppIndicator`…).
pub(super) fn create(app: &AppHandle) -> Result<(), ksni::Error> {
    let pixmap = app
        .default_window_icon()
        .and_then(|image| argb_icon(image.width(), image.height(), image.rgba(), TRAY_ICON_SIZE))
        .into_iter()
        .collect();
    let tray = LibrixTray { app: app.clone(), pixmap };
    let handle = tray.disable_dbus_name(Packaging::current().is_sandboxed()).spawn()?;
    // Une seule icône : un second appel garde la première.
    let _ = TRAY.set(handle);
    Ok(())
}

/// Langue changée : le menu est relu.
pub(super) fn relabel() {
    if let Some(handle) = TRAY.get() {
        handle.update(|_: &mut LibrixTray| ());
    }
}

/// Côté maximal de l'image envoyée à la zone de notification, en pixels : les
/// panneaux l'affichent en 16 à 32 px, 64 reste net sur un écran à forte
/// densité. L'icône de l'application (jusqu'à 512 px, 1 Mo en ARGB32) serait
/// sinon transmise entière sur D-Bus à chaque lecture.
const TRAY_ICON_SIZE: usize = 64;

/// Image RGBA de Tauri en ARGB32 (octets dans l'ordre du réseau), le format
/// de `StatusNotifierItem`, réduite d'un facteur entier pour ne pas dépasser
/// `max` pixels de côté : chaque bloc devient un pixel, couleurs pondérées
/// par l'opacité (pas de liseré sombre autour des bords transparents).
/// `None` si la taille ne correspond pas aux données.
fn argb_icon(width: u32, height: u32, rgba: &[u8], max: usize) -> Option<Icon> {
    let (width, height) = (usize::try_from(width).ok()?, usize::try_from(height).ok()?);
    if rgba.len() != width.checked_mul(height)?.checked_mul(4)? {
        return None;
    }
    let (pixels, _) = rgba.as_chunks::<4>();
    let factor = width.max(height).div_ceil(max.max(1)).max(1);
    let (out_width, out_height) = (width.div_ceil(factor), height.div_ceil(factor));
    let mut data = Vec::with_capacity(out_width * out_height * 4);
    for block_y in 0..out_height {
        for block_x in 0..out_width {
            let mut sum = [0_u64; 4];
            let mut count = 0_u64;
            for y in block_y * factor..((block_y + 1) * factor).min(height) {
                for x in block_x * factor..((block_x + 1) * factor).min(width) {
                    let Some(&[r, g, b, a]) = pixels.get(y * width + x) else { continue };
                    let alpha = u64::from(a);
                    sum[0] += u64::from(r) * alpha;
                    sum[1] += u64::from(g) * alpha;
                    sum[2] += u64::from(b) * alpha;
                    sum[3] += alpha;
                    count += 1;
                }
            }
            let channel = |total: u64, weight: u64| u8::try_from(total.checked_div(weight).unwrap_or(0)).unwrap_or(u8::MAX);
            data.extend([channel(sum[3], count), channel(sum[0], sum[3]), channel(sum[1], sum[3]), channel(sum[2], sum[3])]);
        }
    }
    Some(Icon { width: i32::try_from(out_width).ok()?, height: i32::try_from(out_height).ok()?, data })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tr_icone_convertie_en_argb() {
        let icon = argb_icon(2, 1, &[1, 2, 3, 4, 5, 6, 7, 8], TRAY_ICON_SIZE).expect("taille juste");
        assert_eq!((icon.width, icon.height), (2, 1));
        assert_eq!(icon.data, [4, 1, 2, 3, 8, 5, 6, 7]);
    }

    #[test]
    fn tr_icone_de_taille_fausse_refusee() {
        assert!(argb_icon(2, 2, &[0; 8], TRAY_ICON_SIZE).is_none(), "données trop courtes");
        assert!(argb_icon(1, 1, &[0; 5], TRAY_ICON_SIZE).is_none(), "données trop longues");
        assert!(argb_icon(u32::MAX, u32::MAX, &[], TRAY_ICON_SIZE).is_none(), "taille démesurée");
    }

    #[test]
    fn tr_icone_reduite_a_64_px() {
        let red = [255, 0, 0, 255].repeat(512 * 512);
        let icon = argb_icon(512, 512, &red, TRAY_ICON_SIZE).expect("taille juste");
        assert_eq!((icon.width, icon.height), (64, 64));
        assert_eq!(icon.data.len(), 64 * 64 * 4);
        assert!(icon.data.as_chunks::<4>().0.iter().all(|&p| p == [255, 255, 0, 0]), "rouge opaque gardé");
        let wide = argb_icon(200, 100, &[0_u8; 4].repeat(200 * 100), TRAY_ICON_SIZE).expect("taille juste");
        assert_eq!((wide.width, wide.height), (50, 25), "facteur 4, proportions gardées");
    }

    #[test]
    fn tr_couleurs_ponderees_par_l_opacite() {
        // Un pixel blanc opaque et trois transparents (noirs) : blanc à un quart d'opacité, pas gris.
        let block = [255, 255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        let icon = argb_icon(2, 2, &block, 1).expect("taille juste");
        assert_eq!((icon.width, icon.height), (1, 1));
        assert_eq!(icon.data, [63, 255, 255, 255]);
    }
}
