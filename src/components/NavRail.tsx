import { Icon } from "../icons";
import type { ReactElement } from "react";
import logo from "../assets/logo.png";
import type { Account } from "../types";
import { t } from "../i18n";
import { withKeys } from "../shortcuts";
import { LibrixSpinner } from "./LibrixSpinner";

interface Props {
  accounts: Account[];
  /** Compte du dossier affiché ; null pour la vue unifiée. */
  activeAccountId: string | null;
  dark: boolean;
  onUnified: () => void;
  onAccount: (accountId: string) => void;
  onToggleTheme: () => void;
  onSettings: () => void;
  /** Fenêtre d'aide des raccourcis clavier (lot V). */
  onShortcuts: () => void;
  /** Vue affichée : courrier, agenda ou contacts. */
  view: "mail" | "calendar" | "contacts";
  onView: (view: "calendar" | "contacts") => void;
  /** Courrier, agendas et contacts relus sur les serveurs (lot IFD). */
  onSync: () => void;
  syncing: boolean;
}

/** Deux initiales : « Mailo 1 » → « M1 », « Gmail perso » → « GP ». */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Entrée de la barre latérale : une icône et son nom dessous (docs/CHARTE.md). */
function Entry(p: {
  icon: ReactElement;
  label: string;
  /** Nom accessible, s'il en dit plus que le nom affiché (qu'il contient). */
  name?: string;
  title?: string;
  active?: boolean;
  /** Travail en cours : l'entrée le dit et ne relance rien. */
  busy?: boolean;
  /** Raccourci clavier annoncé (`aria-keyshortcuts`). */
  keys?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={p.active ? "navrail-entry active" : "navrail-entry"}
      title={p.title}
      aria-label={p.name}
      aria-current={p.active ? "page" : undefined}
      aria-busy={p.busy || undefined}
      aria-keyshortcuts={p.keys}
      onClick={p.busy ? undefined : p.onClick}
    >
      {p.icon}
      <span className="navrail-entry-label">{p.label}</span>
    </button>
  );
}

/**
 * Barre latérale (lot IFD) : icône de Librix Mail, modules nommés, comptes ;
 * en bas, « Synchroniser », « Aide », la bascule clair/sombre et « Paramètres »,
 * l'un sous l'autre.
 */
export function NavRail(p: Props) {
  return (
    <nav className="navrail" aria-label={t("Modules et comptes")}>
      <img className="navrail-logo" src={logo} alt="Librix Mail" title="Librix Mail" />
      <Entry
        icon={<Icon name="mail" />}
        label={t("Courrier")}
        title={t("Boîte de réception unifiée")}
        active={p.view === "mail"}
        onClick={p.onUnified}
      />
      <Entry icon={<Icon name="calendar" />} label={t("Agenda")} active={p.view === "calendar"} onClick={() => p.onView("calendar")} />
      <Entry icon={<Icon name="contacts" />} label={t("Contacts")} active={p.view === "contacts"} onClick={() => p.onView("contacts")} />
      <div className="navrail-accounts">
        {p.accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            className={p.view === "mail" && a.id === p.activeAccountId ? "navrail-account active" : "navrail-account"}
            title={`${a.name} — ${a.email}`}
            aria-label={a.name}
            onClick={() => p.onAccount(a.id)}
          >
            <span className="navrail-avatar" style={{ background: a.color }}>
              {initials(a.name)}
            </span>
          </button>
        ))}
      </div>
      <span className="navrail-spacer" />
      <Entry
        icon={p.syncing ? <LibrixSpinner size={20} /> : <Icon name="sync" />}
        label={t("Synchroniser")}
        name={t("Tout synchroniser")}
        title={t("Relire le courrier, les agendas et les contacts sur les serveurs")}
        busy={p.syncing}
        onClick={p.onSync}
      />
      <Entry
        icon={<Icon name="help" />}
        label={t("Aide")}
        name={t("Aide : raccourcis clavier")}
        title={withKeys(t("Raccourcis clavier"), "help")}
        keys="?"
        onClick={p.onShortcuts}
      />
      <Entry
        icon={p.dark ? <Icon name="theme-light" /> : <Icon name="theme-dark" />}
        label={p.dark ? t("Clair") : t("Sombre")}
        name={p.dark ? t("Thème clair") : t("Thème sombre")}
        onClick={p.onToggleTheme}
      />
      <Entry icon={<Icon name="settings" />} label={t("Paramètres")} name={t("Comptes et paramètres")} onClick={p.onSettings} />
    </nav>
  );
}
