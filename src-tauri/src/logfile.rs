//! Journal sur disque (lot RC2).
//!
//! Tout ce que [`crate::diag::report`] écrit sur la sortie d'erreur est aussi
//! écrit ici, avec la date et l'heure : un problème se comprend après coup,
//! même quand Librix Mail n'a pas été lancé depuis un terminal.
//!
//! - Fichier `librixmail.log` dans le dossier `logs` des données de
//!   l'application (en mode portable : `data/logs`, rien sur le PC).
//! - Au-delà de 1 Mo, il devient `librixmail.1.log`, les anciens glissent
//!   jusqu'à `librixmail.4.log`, le plus ancien est effacé : cinq fichiers
//!   au plus.
//! - Jamais de mot de passe, de jeton ni de contenu de message : seuls les
//!   textes passés à `diag::report` (déjà nettoyés) et à `diag::detail` y
//!   arrivent. En mode normal, les adresses sont réduites à leur première
//!   lettre et à leur domaine (`f…@netcourrier.com`) ; le mode détaillé,
//!   choisi par l'utilisateur pour enquêter, les garde en entier et se coupe
//!   de lui-même au bout de 24 heures, redémarrages compris (fichier
//!   `detailed-until` du même dossier).

use std::fs::{self, File, OpenOptions};
use std::io::{Read as _, Write as _};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, SystemTime};

/// Nom du fichier en cours.
const FILE_NAME: &str = "librixmail.log";
/// Taille à partir de laquelle le fichier en cours est mis de côté.
const MAX_BYTES: u64 = 1024 * 1024;
/// Anciens fichiers gardés (`librixmail.1.log` … `librixmail.4.log`).
const KEPT: u32 = 4;
/// Durée du mode détaillé, coupé ensuite de lui-même.
const DETAILED_FOR: Duration = Duration::from_hours(24);
/// Fichier qui garde la fin du mode détaillé d'un lancement à l'autre
/// (secondes depuis 1970) : activé, il le reste après un redémarrage
/// jusqu'à son terme, et le début de la synchronisation est noté en entier.
const DETAILED_FILE: &str = "detailed-until";
/// Fin du journal rendue par « Copier le journal ».
const TAIL_BYTES: u64 = 512 * 1024;

/// Fichier ouvert et sa taille actuelle.
struct Sink {
    dir: PathBuf,
    /// `None` le temps d'un changement de fichier (Windows refuse de
    /// renommer un fichier ouvert).
    file: Option<File>,
    size: u64,
}

static SINK: OnceLock<Mutex<Sink>> = OnceLock::new();
/// Fin du mode détaillé, s'il est actif.
static DETAILED_UNTIL: Mutex<Option<SystemTime>> = Mutex::new(None);

/// Ouvre le journal dans `dir` (créé au besoin) et y note le démarrage.
/// Sans effet après le premier appel ; un échec est signalé sur la sortie
/// d'erreur et le journal reste alors sur le terminal seul.
pub(crate) fn init(dir: &Path, startup: &str) {
    if SINK.get().is_some() {
        return;
    }
    match fs::create_dir_all(dir).and_then(|()| open_sink(dir)) {
        Ok(sink) => {
            let _ = SINK.set(Mutex::new(sink));
            write(startup);
            let now = SystemTime::now();
            if let Some(end) = stored_end(dir, now) {
                *DETAILED_UNTIL.lock().unwrap_or_else(PoisonError::into_inner) = Some(end);
                let left = end.duration_since(now).unwrap_or_default();
                write(&format!("journal détaillé toujours actif (encore {} min)", left.as_secs() / 60));
            }
        }
        Err(e) => {
            let _ignored = writeln!(std::io::stderr().lock(), "Librix Mail : journal impossible dans {} : {e}", dir.display());
        }
    }
}

fn open_sink(dir: &Path) -> std::io::Result<Sink> {
    let mut options = OpenOptions::new();
    options.create(true).append(true);
    // Lisible par l'utilisateur seul, comme les fichiers S/MIME.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let file = options.open(dir.join(FILE_NAME))?;
    let size = file.metadata()?.len();
    Ok(Sink { dir: dir.to_path_buf(), file: Some(file), size })
}

fn old_name(n: u32) -> String {
    format!("librixmail.{n}.log")
}

impl Sink {
    fn write_line(&mut self, line: &str) {
        if self.size >= MAX_BYTES {
            // Changement raté (disque plein…) : on continue dans le même fichier.
            let _ignored = self.rotate();
        }
        let Some(file) = self.file.as_mut() else { return };
        if file.write_all(line.as_bytes()).and_then(|()| file.write_all(b"\n")).is_ok() {
            self.size = self.size.saturating_add(u64::try_from(line.len()).unwrap_or(u64::MAX)).saturating_add(1);
        }
    }

    /// Met le fichier en cours de côté et en ouvre un nouveau.
    fn rotate(&mut self) -> std::io::Result<()> {
        self.file = None;
        let result = shift_files(&self.dir);
        let reopened = open_sink(&self.dir)?;
        self.file = reopened.file;
        self.size = reopened.size;
        result
    }
}

/// Décale les anciens fichiers d'un rang (le plus ancien est remplacé) et met
/// le fichier en cours de côté sous `librixmail.1.log`.
fn shift_files(dir: &Path) -> std::io::Result<()> {
    for n in (1..KEPT).rev() {
        let from = dir.join(old_name(n));
        if from.exists() {
            fs::rename(&from, dir.join(old_name(n + 1)))?;
        }
    }
    fs::rename(dir.join(FILE_NAME), dir.join(old_name(1)))
}

/// Écrit une ligne datée dans le journal (rien s'il n'est pas ouvert).
/// Hors mode détaillé, les adresses sont réduites (voir [`mask_addresses`]).
pub(crate) fn write(text: &str) {
    let Some(sink) = SINK.get() else { return };
    let text = if detailed() { text.to_string() } else { mask_addresses(text) };
    let now = jiff::Zoned::now().strftime("%Y-%m-%d %H:%M:%S").to_string();
    sink.lock().unwrap_or_else(PoisonError::into_inner).write_line(&format!("{now} {text}"));
}

/// Comme [`write`], pour le crochet de panique : rien si le journal est en
/// cours d'écriture (une panique pendant l'écriture ne doit pas bloquer).
pub(crate) fn write_from_panic(text: &str) {
    let Some(sink) = SINK.get() else { return };
    let now = jiff::Zoned::now().strftime("%Y-%m-%d %H:%M:%S").to_string();
    let line = format!("{now} {}", mask_addresses(text));
    match sink.try_lock() {
        Ok(mut sink) => sink.write_line(&line),
        Err(std::sync::TryLockError::Poisoned(p)) => p.into_inner().write_line(&line),
        Err(std::sync::TryLockError::WouldBlock) => {}
    }
}

/// Note la correspondance entre les identifiants internes des comptes et
/// leurs adresses (adresses réduites hors mode détaillé, voir [`write`]) :
/// sans elle, `imap1797015095501` ne dit rien à la lecture du journal.
pub(crate) fn accounts(list: &[crate::config::AccountConfig]) {
    for a in list {
        write(&format!("compte {} : {} ({})", a.id, a.email, a.imap.host));
    }
}

/// Le mode détaillé est-il actif ? Coupé de lui-même une fois son délai passé.
pub(crate) fn detailed() -> bool {
    let mut until = DETAILED_UNTIL.lock().unwrap_or_else(PoisonError::into_inner);
    match *until {
        Some(end) if SystemTime::now() < end => true,
        Some(_) => {
            *until = None;
            false
        }
        None => false,
    }
}

/// Active (pour 24 heures) ou coupe le mode détaillé, et le note au journal.
pub(crate) fn set_detailed(on: bool) {
    let end = on.then(|| SystemTime::now() + DETAILED_FOR);
    *DETAILED_UNTIL.lock().unwrap_or_else(PoisonError::into_inner) = end;
    if let Some(dir) = dir() {
        store_end(&dir, end);
    }
    write(if on { "journal détaillé activé pour 24 heures" } else { "journal détaillé coupé" });
}

/// Fin du mode détaillé gardée par un lancement précédent, si elle est
/// encore à venir. Bornée à 24 heures (horloge reculée, fichier modifié) ;
/// passée ou illisible, le fichier est effacé.
fn stored_end(dir: &Path, now: SystemTime) -> Option<SystemTime> {
    let path = dir.join(DETAILED_FILE);
    let secs: u64 = fs::read_to_string(&path).ok()?.trim().parse().ok()?;
    let end = SystemTime::UNIX_EPOCH.checked_add(Duration::from_secs(secs)).map(|end| end.min(now + DETAILED_FOR));
    if end.is_some_and(|end| end > now) {
        return end;
    }
    let _ignored = fs::remove_file(&path);
    None
}

/// Garde la fin du mode détaillé pour les lancements suivants (`None` : coupé).
fn store_end(dir: &Path, end: Option<SystemTime>) {
    let path = dir.join(DETAILED_FILE);
    let _ignored = match end {
        Some(end) => fs::write(&path, end.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs()).to_string()),
        None => fs::remove_file(&path),
    };
}

/// Dossier du journal, s'il est ouvert.
pub(crate) fn dir() -> Option<PathBuf> {
    SINK.get().map(|sink| sink.lock().unwrap_or_else(PoisonError::into_inner).dir.clone())
}

/// Fin du journal (fichier précédent compris), au plus `TAIL_BYTES` octets,
/// commençant au début d'une ligne : ce que « Copier le journal » rend.
pub(crate) fn tail() -> String {
    let Some(dir) = dir() else { return String::new() };
    tail_of(&dir, TAIL_BYTES)
}

fn tail_of(dir: &Path, max: u64) -> String {
    let mut bytes = Vec::new();
    for name in [old_name(1), FILE_NAME.to_string()] {
        let _ignored = File::open(dir.join(name)).and_then(|mut f| f.read_to_end(&mut bytes));
    }
    let len = u64::try_from(bytes.len()).unwrap_or(u64::MAX);
    if len > max {
        let cut = usize::try_from(len - max).unwrap_or(0);
        let start = bytes[cut..].iter().position(|&b| b == b'\n').map_or(cut, |i| cut + i + 1);
        bytes.drain(..start);
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

/// Réduit chaque adresse à la première lettre de sa partie locale et à son
/// domaine : `fajoffre.perso@netcourrier.com` → `f…@netcourrier.com`.
fn mask_addresses(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let is_local = |c: char| c.is_alphanumeric() || "._%+-'".contains(c);
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        // Début d'une partie locale suivie d'un « @ » et d'un domaine ?
        if is_local(chars[i]) && (i == 0 || !is_local(chars[i - 1])) {
            let end = (i..chars.len()).find(|&j| !is_local(chars[j])).unwrap_or(chars.len());
            let has_domain = chars.get(end) == Some(&'@') && chars.get(end + 1).is_some_and(|c| c.is_alphanumeric());
            if has_domain && end > i {
                out.push(chars[i]);
                out.push('…');
                i = end;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Dossier temporaire propre à un test.
    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("librixmail-journal-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn mode_detaille_garde_d_un_lancement_a_l_autre() {
        let dir = temp_dir("detaille");
        let now = SystemTime::now();
        assert_eq!(stored_end(&dir, now), None, "jamais activé");

        let end = now + Duration::from_hours(3);
        store_end(&dir, Some(end));
        let kept = stored_end(&dir, now).expect("encore actif");
        assert_eq!(
            kept.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs(),
            end.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs()
        );

        // Terme passé : oublié, fichier effacé.
        assert_eq!(stored_end(&dir, end + Duration::from_secs(1)), None);
        assert!(!dir.join(DETAILED_FILE).exists());

        // Fin lointaine (horloge reculée) : bornée à 24 heures.
        store_end(&dir, Some(now + Duration::from_hours(24 * 30)));
        assert!(stored_end(&dir, now).is_some_and(|e| e <= now + DETAILED_FOR));

        // Coupé : fichier effacé.
        store_end(&dir, None);
        assert_eq!(stored_end(&dir, now), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn adresses_reduites_au_domaine() {
        assert_eq!(mask_addresses("compte fajoffre.perso@netcourrier.com : délai dépassé"), "compte f…@netcourrier.com : délai dépassé");
        assert_eq!(mask_addresses("<a@b.fr>, x+y@exemple.org"), "<a…@b.fr>, x…@exemple.org");
        assert_eq!(mask_addresses("dossier INBOX, UID 347933"), "dossier INBOX, UID 347933", "texte sans adresse inchangé");
        assert_eq!(mask_addresses("fin@"), "fin@", "« @ » sans domaine laissé tel quel");
    }

    #[test]
    fn fichier_mis_de_cote_au_dela_de_la_limite() {
        let dir = temp_dir("rotation");
        let mut sink = open_sink(&dir).unwrap();
        sink.size = MAX_BYTES;
        sink.write_line("première ligne du nouveau fichier");
        assert!(dir.join(old_name(1)).exists(), "ancien fichier gardé");
        assert_eq!(fs::read_to_string(dir.join(FILE_NAME)).unwrap(), "première ligne du nouveau fichier\n");
        // Cinq fichiers au plus : le plus ancien disparaît.
        for _ in 0..KEPT + 2 {
            sink.size = MAX_BYTES;
            sink.write_line("x");
        }
        assert!(dir.join(old_name(KEPT)).exists());
        assert!(!dir.join(old_name(KEPT + 1)).exists(), "jamais plus de {KEPT} anciens fichiers");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn fin_du_journal_commence_a_une_ligne() {
        let dir = temp_dir("fin");
        fs::write(dir.join(old_name(1)), "ancienne 1\nancienne 2\n").unwrap();
        fs::write(dir.join(FILE_NAME), "récente 1\nrécente 2\n").unwrap();
        assert_eq!(tail_of(&dir, 1_000), "ancienne 1\nancienne 2\nrécente 1\nrécente 2\n", "fichier précédent compris");
        let short = tail_of(&dir, 15);
        assert!(short.starts_with("récente"), "coupé au début d'une ligne : {short:?}");
        let _ = fs::remove_dir_all(&dir);
    }
}
