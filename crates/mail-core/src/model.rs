//! Types partagés entre le cœur, la couche Tauri et le frontend.
//! Avec la feature `serde`, ils sont sérialisés en camelCase pour TypeScript.

/// Identifiant de compte, choisi à sa création.
pub type AccountId = String;
/// Identifiant de dossier : `"<compte>:<chemin IMAP>"`, ex. `"pro:Clients/Client A"`.
pub type FolderId = String;
/// Identifiant de message, attribué par le magasin.
pub type MessageId = u64;

/// Rôle d'un dossier (attributs spéciaux IMAP, RFC 6154).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub enum FolderRole {
    /// Boîte de réception.
    Inbox,
    /// Brouillons.
    Drafts,
    /// Éléments envoyés.
    Sent,
    /// Archives.
    Archive,
    /// Corbeille.
    Trash,
    /// Courrier indésirable.
    Junk,
    /// Dossier créé par l'utilisateur.
    Custom,
}

/// Compte de messagerie.
#[derive(Debug, Clone, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct Account {
    /// Identifiant choisi à la création du compte, repris dans les `FolderId`.
    pub id: AccountId,
    /// Nom donné au compte dans l'interface (« Pro », « Perso »…).
    pub name: String,
    /// Adresse électronique du compte.
    pub email: String,
    /// Couleur d'identification du compte dans l'interface (#rrggbb).
    pub color: String,
}

/// Dossier d'un compte.
#[derive(Debug, Clone, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct Folder {
    /// Identifiant (`compte:chemin`).
    pub id: FolderId,
    /// Compte du dossier.
    pub account_id: AccountId,
    /// Nom affiché (dernier segment du chemin).
    pub name: String,
    /// Chemin complet côté serveur, séparateur `/`.
    pub path: String,
    /// Dossier parent, absent à la racine.
    pub parent_id: Option<FolderId>,
    /// Profondeur dans l'arborescence (0 à la racine).
    pub depth: u32,
    /// Rôle (réception, envoyés, corbeille…), `Custom` pour un dossier ordinaire.
    pub role: FolderRole,
    /// Messages non lus.
    pub unread: u32,
    /// Messages au total.
    pub total: u32,
    /// Abonné côté serveur (LSUB). Les dossiers non abonnés n'apparaissent
    /// que dans la vue détaillée par compte, comme dans Thunderbird.
    #[cfg_attr(feature = "serde", serde(default = "yes"))]
    pub subscribed: bool,
}

#[cfg(feature = "serde")]
fn yes() -> bool {
    true
}

/// Drapeaux IMAP d'un message.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct Flags {
    /// `\Seen`
    pub seen: bool,
    /// `\Flagged`
    pub flagged: bool,
    /// `\Answered`
    pub answered: bool,
    /// Mots-clés (lot ET) : étiquettes et marques d'autres logiciels, triés
    /// (voir [`crate::keywords`]).
    #[cfg_attr(feature = "serde", serde(default))]
    pub keywords: Vec<String>,
}

impl Flags {
    /// Drapeaux d'un message lus dans une liste IMAP (`FETCH FLAGS`).
    #[must_use]
    pub fn from_imap<'a>(flags: impl IntoIterator<Item = &'a str> + Clone) -> Self {
        let has = |name: &str| flags.clone().into_iter().any(|f| f.eq_ignore_ascii_case(name));
        Self { seen: has("\\Seen"), flagged: has("\\Flagged"), answered: has("\\Answered"), keywords: crate::keywords::normalize(flags) }
    }

    /// Liste IMAP à joindre à `APPEND` (drapeaux système puis mots-clés).
    #[must_use]
    pub fn to_imap(&self) -> Vec<String> {
        let system = [(self.seen, "\\Seen"), (self.flagged, "\\Flagged"), (self.answered, "\\Answered")];
        system.into_iter().filter(|(on, _)| *on).map(|(_, f)| f.to_string()).chain(self.keywords.iter().cloned()).collect()
    }
}

/// Message brut tel que l'échange IMAP le manipule :
/// `FETCH BODY.PEEK[] FLAGS INTERNALDATE` d'un côté, `APPEND` de l'autre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawMessage {
    /// Contenu RFC 822 complet, en-têtes compris.
    pub bytes: Vec<u8>,
    /// Lu, suivi, répondu.
    pub flags: Flags,
    /// Date de réception côté serveur (timestamp Unix, secondes).
    pub internal_date: i64,
}

/// Ligne d'un message dans la liste.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct MessageSummary {
    /// Identifiant attribué par le magasin ; change si le message est déplacé.
    pub id: MessageId,
    /// Dossier qui contient le message.
    pub folder_id: FolderId,
    /// Compte du dossier.
    pub account_id: AccountId,
    /// Nom affiché de l'expéditeur.
    pub from_name: String,
    /// Adresse de l'expéditeur.
    pub from_email: String,
    /// Objet décodé (RFC 2047).
    pub subject: String,
    /// Début du texte, pour l'aperçu.
    pub preview: String,
    /// Timestamp Unix (secondes).
    pub date: i64,
    /// Lu, suivi, répondu.
    pub flags: Flags,
    /// Vrai si le message a des pièces jointes.
    pub has_attachments: bool,
    /// UID IMAP dans son dossier (0 : inconnu). Distingue deux messages par
    /// ailleurs identiques (règles, relecture complète n° 50).
    pub uid: u32,
}

/// Message complet, pour l'affichage.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct Message {
    /// Ce qu'en montre la liste.
    #[cfg_attr(feature = "serde", serde(flatten))]
    pub summary: MessageSummary,
    /// Destinataires, pour l'affichage.
    pub to: String,
    /// Corps en HTML.
    pub body_html: String,
    /// Adresses des en-têtes `To`, `Cc` et `Reply-To` (pour Répondre / Répondre à tous).
    pub to_list: Vec<String>,
    /// Adresses de l'en-tête `Cc`.
    pub cc_list: Vec<String>,
    /// Tous les destinataires `To` tels que montrés (`Nom <adresse>`, groupes
    /// dépliés) ; vide pour un corps gardé avant de les connaître (lot DT).
    #[cfg_attr(feature = "serde", serde(default))]
    pub to_names: Vec<String>,
    /// Tous les destinataires `Cc` tels que montrés (lot DT).
    #[cfg_attr(feature = "serde", serde(default))]
    pub cc_names: Vec<String>,
    /// Adresses de l'en-tête `Reply-To`.
    pub reply_to: Vec<String>,
    /// `Message-ID` et `References`, pour rattacher la réponse au fil de discussion.
    pub message_id: String,
    /// En-tête `References`.
    pub references: String,
    /// Pièces jointes (hors images intégrées au corps).
    pub attachments: Vec<AttachmentInfo>,
    /// Images distantes autorisées (et intégrées au cache) pour ce message.
    pub images_allowed: bool,
    /// Corps nettoyé (liste blanche) pour la citation et les brouillons ;
    /// vide dans le cœur métier, calculé par l'application à la demande.
    #[cfg_attr(feature = "serde", serde(default))]
    pub body_simple: String,
    /// Version texte du corps (mode d'affichage « Texte ») ; vide dans le
    /// cœur métier, calculée par l'application à la demande.
    #[cfg_attr(feature = "serde", serde(default))]
    pub body_text: String,
    /// Signature S/MIME vérifiée, en JSON (lot D1) ; vide si le message n'est
    /// pas signé, `?` s'il n'a pas encore été examiné ; rempli par l'application.
    #[cfg_attr(feature = "serde", serde(default))]
    pub signature: String,
    /// Message chiffré en S/MIME (lot D3a) : vide s'il ne l'est pas, `ok` une
    /// fois déchiffré (en mémoire seulement), sinon pourquoi il ne l'a pas été ;
    /// rempli par l'application.
    #[cfg_attr(feature = "serde", serde(default))]
    pub encryption: String,
    /// Expéditeur que le serveur de réception n'a pas pu authentifier (lot G1) :
    /// vide, `dmarc` ou `spf` ; rempli par l'application.
    #[cfg_attr(feature = "serde", serde(default))]
    pub sender_check: String,
    /// Expéditeur authentifié de façon positive par le serveur de réception
    /// (`dmarc=pass`, ou DKIM aligné) : seule condition pour afficher d'office
    /// les images d'un expéditeur de confiance (lot IM).
    #[cfg_attr(feature = "serde", serde(default))]
    pub sender_verified: bool,
    /// Accusé de lecture demandé (lot AR) : adresse où l'envoyer
    /// (`Disposition-Notification-To`), vide sinon.
    #[cfg_attr(feature = "serde", serde(default))]
    pub receipt_to: String,
    /// Prudence pour cet accusé (lot AR, RFC 8098 §2.1) : vide si rien
    /// n'empêche de l'envoyer de soi-même, sinon la raison (`return-path` :
    /// l'adresse n'est pas celle qui a envoyé le message ; `several` :
    /// plusieurs adresses).
    #[cfg_attr(feature = "serde", serde(default))]
    pub receipt_check: String,
    /// Désabonnement proposé par le message (lot DS, `List-Unsubscribe`) :
    /// vide, `one-click` (RFC 8058), `mail` ou `link` ; rempli par l'application.
    #[cfg_attr(feature = "serde", serde(default))]
    pub unsubscribe: String,
    /// Adresse du désabonnement (`https://…` ou `mailto:…`), vide sans désabonnement.
    #[cfg_attr(feature = "serde", serde(default))]
    pub unsubscribe_to: String,
}

/// Pièce jointe d'un message reçu ; le contenu est téléchargé à la demande.
#[derive(Debug, Clone, PartialEq, Eq)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize), serde(rename_all = "camelCase"))]
pub struct AttachmentInfo {
    /// Position parmi les pièces jointes du message (référence pour le téléchargement).
    pub index: u32,
    /// Nom du fichier.
    pub name: String,
    /// Type MIME annoncé.
    pub content_type: String,
    /// Taille décodée, en octets.
    pub size: u64,
}
