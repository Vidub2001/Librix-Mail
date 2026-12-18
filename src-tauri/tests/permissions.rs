//! Lot 1 : cohérence entre les commandes de l'application, leur déclaration
//! dans `build.rs` et les droits des fenêtres (`capabilities/`).
//! Une commande oubliée dans `build.rs` ne serait soumise à aucun contrôle.

use std::collections::BTreeSet;

fn between<'a>(text: &'a str, start: &str, end: &str) -> &'a str {
    let from = text.find(start).unwrap_or_else(|| panic!("« {start} » introuvable")) + start.len();
    let len = text[from..].find(end).unwrap_or_else(|| panic!("« {end} » introuvable"));
    &text[from..from + len]
}

fn handler_commands() -> BTreeSet<String> {
    let lib = include_str!("../src/lib.rs");
    between(lib, "generate_handler![", "])")
        .split(',')
        .filter_map(|item| item.trim().rsplit("::").next().map(str::to_string))
        .filter(|name| !name.is_empty())
        .collect()
}

fn declared_commands() -> BTreeSet<String> {
    between(include_str!("../build.rs"), "COMMANDS: &[&str] = &[", "];")
        .split(',')
        .map(|item| item.trim().trim_matches('"').to_string())
        .filter(|name| !name.is_empty())
        .collect()
}

fn granted(capability: &str) -> BTreeSet<String> {
    capability.split('"').filter_map(|s| s.strip_prefix("allow-")).map(|s| s.replace('-', "_")).collect()
}

#[test]
fn toutes_les_commandes_sont_declarees() {
    assert_eq!(handler_commands(), declared_commands(), "build.rs et generate_handler! doivent lister les mêmes commandes");
}

#[test]
fn les_droits_des_fenetres_existent() {
    let declared = declared_commands();
    for (name, file) in [
        ("default", include_str!("../capabilities/default.json")),
        ("message", include_str!("../capabilities/message.json")),
        ("compose", include_str!("../capabilities/compose.json")),
        ("preview", include_str!("../capabilities/preview.json")),
    ] {
        let unknown: Vec<_> = granted(file).difference(&declared).cloned().collect();
        assert!(unknown.is_empty(), "{name}.json accorde des commandes inconnues : {unknown:?}");
    }
}

/// Liste exacte des commandes des fenêtres secondaires : tout ajout est un
/// choix délibéré, à reporter dans `docs/MODELE-MENACE.md`.
#[test]
fn droits_exacts_des_fenetres_secondaires() {
    let message: Vec<String> = granted(include_str!("../capabilities/message.json")).into_iter().collect();
    assert_eq!(
        message,
        [
            "answer_invitation",
            "body_views",
            "check_signature",
            "event_save",
            "get_message",
            "list_accounts",
            "list_folders",
            "log_ui_error",
            "move_messages",
            "move_to_role",
            "notify_main",
            "open_attachment",
            "open_url",
            "open_window",
            "pim_collections",
            "pim_delete",
            "read_invitation",
            "save_attachment",
            "set_flagged",
            "set_label",
            "set_seen",
            "show_images",
            "unsubscribe",
            "window_bootstrap",
        ],
        "fenêtre de message : 24 commandes (lot ET : étiquettes ; lot DS : désabonnement ; 0.8.1 : erreurs au journal)"
    );
    let compose: Vec<String> = granted(include_str!("../capabilities/compose.json")).into_iter().collect();
    assert_eq!(
        compose,
        [
            "address_suggest",
            "body_views",
            "discard_draft",
            "forget_address",
            "list_accounts",
            "notify_main",
            "open_draft",
            "save_draft",
            "save_draft_backup",
            "schedule_send",
            "send_message",
            "smime_missing",
            "smime_signers",
            "window_bootstrap",
        ],
        "fenêtre de rédaction : 14 commandes (lot W2 : programmer un envoi ; annuler un envoi, lister et retirer les messages programmés restent à la fenêtre principale ; lot SG : modèles nettoyés par body_views)"
    );
    let preview: Vec<String> = granted(include_str!("../capabilities/preview.json")).into_iter().collect();
    assert_eq!(
        preview,
        ["preview_attachment", "window_bootstrap"],
        "fenêtre d'aperçu : 2 commandes (lot AP : sa pièce jointe et ses réglages, rien d'autre)"
    );
    // Ni événements (émission ou écoute), ni autre droit du cœur que la fermeture.
    let core: Vec<&str> = include_str!("../capabilities/preview.json").split('"').filter(|s| s.starts_with("core:")).collect();
    assert_eq!(core, ["core:window:allow-close"], "fenêtre d'aperçu : seulement core:window:allow-close");
}

/// Lot 9c : les fenêtres secondaires écoutent les événements mais n'en
/// émettent pas ; elles préviennent la fenêtre principale par `notify_main`.
#[test]
fn fenetres_secondaires_sans_emission_d_evenements() {
    for (name, file) in
        [("message", include_str!("../capabilities/message.json")), ("compose", include_str!("../capabilities/compose.json"))]
    {
        assert!(!file.contains("core:event:default"), "{name} : core:event:default accorde l'émission d'événements");
        assert!(!file.contains("allow-emit"), "{name} : émission d'événements accordée");
        assert!(file.contains("core:event:allow-listen"), "{name} : l'écoute des événements est nécessaire");
    }
    let main = include_str!("../capabilities/default.json");
    let granted_main = granted(main);
    for only_main in ["draft_backups", "clear_draft_backup"] {
        assert!(granted_main.contains(only_main), "main : {only_main} manquant");
    }
}

#[test]
fn la_redaction_n_a_pas_acces_aux_comptes() {
    let compose = granted(include_str!("../capabilities/compose.json"));
    let message = granted(include_str!("../capabilities/message.json"));
    // Certificats S/MIME (lot D2) : importés, retirés et réglés depuis la fenêtre principale seulement.
    for forbidden in [
        "export_backup",
        "import_backup",
        "test_account",
        "add_account",
        "update_account",
        "answer_dav_site",
        "remove_account",
        "list_account_configs",
        "smime_identity",
        "smime_import",
        "smime_remove",
        "smime_sign_by_default",
        "smime_correspondents",
        "smime_forget_correspondent",
        "smime_set_cipher",
        // Règles et signatures du cache chiffré (audit S8) : fenêtre principale seulement.
        "prefs_get",
        "prefs_set",
    ] {
        assert!(!compose.contains(forbidden), "compose : {forbidden} ne doit pas être accordé");
        assert!(!message.contains(forbidden), "message : {forbidden} ne doit pas être accordé");
    }
    // Les liens d'un message s'ouvrent dans le navigateur externe (lot 4b) :
    // la fenêtre de message en a besoin, pas la rédaction.
    assert!(!compose.contains("open_url"), "compose : open_url ne doit pas être accordé");
    assert!(message.contains("open_url"), "message : open_url est nécessaire pour les liens");
    assert!(!compose.contains("open_window"), "une fenêtre de rédaction n'ouvre pas d'autres fenêtres");
}

/// Lot DR : les réglages gardés dans le cache chiffré sont listés deux fois,
/// côté Rust (`SECURE_PREFS`, ce que `prefs_set` accepte) et côté interface
/// (`SECURE_KEYS`) ; une clé oubliée côté Rust serait refusée à l'écriture.
#[test]
fn reglages_chiffres_identiques_des_deux_cotes() {
    let quoted = |line: &str| -> Vec<String> { line.split('"').skip(1).step_by(2).map(str::to_string).collect() };
    let rust = include_str!("../src/windows.rs").lines().find(|l| l.contains("const SECURE_PREFS")).map_or_default(quoted);
    let front = include_str!("../../src/secure-store.ts").lines().find(|l| l.contains("const SECURE_KEYS")).map_or_default(quoted);
    assert!(rust.contains(&"librix.searches".to_string()), "SECURE_PREFS : {rust:?}");
    assert_eq!(rust, front, "SECURE_PREFS (windows.rs) et SECURE_KEYS (secure-store.ts) doivent lister les mêmes clés");
}
