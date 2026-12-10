// Groupes de contacts (lot GR) : nom, carnet et membres d'un groupe.
import { Avatar, Button, Field, Input, Select } from "@fluentui/react-components";
import { Icon } from "../icons";
import { useState } from "react";
import { groupAddresses, looksLikeAddress, MAX_MEMBERS, memberCandidates, membersOf } from "../contact-groups";
import { t } from "../i18n";
import { LibrixSpinner } from "./LibrixSpinner";
import { incomplete } from "../required";
import type { Contact, PimCollection } from "../types";

interface Props {
  draft: Contact;
  onChange: (draft: Contact) => void;
  /** Toutes les fiches (membres possibles). */
  all: readonly Contact[];
  books: PimCollection[];
  book: string;
  onBook: (url: string) => void;
  bookLabel: (b: PimCollection) => string;
  display: (c: Contact) => string;
  busy: boolean;
  onSave: () => void;
  onDelete: () => void;
  /** Écrire au groupe : ses adresses, séparées par des points-virgules. */
  onWrite: (addresses: string) => void;
}

export function ContactGroupForm({ draft, onChange, all, books, book, onBook, bookLabel, display, busy, onSave, onDelete, onWrite }: Props) {
  const [query, setQuery] = useState("");
  const members = membersOf(draft, all);
  const { emails, missing } = groupAddresses(draft, all);
  const candidates = memberCandidates(draft, all, query);
  const typed = query.trim();
  const full = (draft.members ?? []).length >= MAX_MEMBERS;
  const add = (ref: string) => {
    onChange({ ...draft, members: [...(draft.members ?? []), ref] });
    setQuery("");
  };
  const remove = (ref: string) => onChange({ ...draft, members: (draft.members ?? []).filter((m) => m !== ref) });

  return (
    <div className="contact-form">
      <div className="contact-head">
        <Avatar icon={<Icon name="group" />} size={56} color="brand" aria-hidden />
        <h2>{draft.name.trim() || t("Nouveau groupe")}</h2>
        <span className="contact-actions">
          {emails.length > 0 && (
            <Button icon={<Icon name="mail" />} onClick={() => onWrite(emails.join("; "))}>
              {t("Écrire au groupe")}
            </Button>
          )}
          <Button appearance="primary" icon={busy ? <LibrixSpinner size={16} aria-label={t("Enregistrement…")} /> : <Icon name="save" />} {...incomplete(draft.name.trim() ? undefined : t("Donnez un nom au groupe."), busy)} onClick={onSave}>
            {t("Enregistrer")}
          </Button>
          <Button icon={<Icon name="delete" />} disabled={busy} onClick={onDelete}>
            {draft.id ? t("Supprimer") : t("Annuler")}
          </Button>
        </span>
      </div>
      <Field label={t("Carnet d'adresses")} hint={t("Outlook.com et Google ne gardent pas de groupes : leurs groupes restent sur cet ordinateur.")}>
        <Select value={book} onChange={(_, d) => onBook(d.value)}>
          {books.map((b) => (
            <option key={b.url} value={b.url}>
              {bookLabel(b)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Nom du groupe")}>
        <Input value={draft.name} autoFocus={!draft.id} onChange={(_, d) => onChange({ ...draft, name: d.value })} />
      </Field>
      <Field
        label={t("Membres ({n})", { n: members.length })}
        hint={missing > 0 ? (missing > 1 ? t("{n} membres sans adresse ne recevront pas les messages.", { n: missing }) : t("Un membre sans adresse ne recevra pas les messages.")) : undefined}
      >
        <div className="group-members">
          <div className="group-add">
            <Input
              value={query}
              disabled={full}
              placeholder={full ? t("{max} membres au plus", { max: MAX_MEMBERS }) : t("Ajouter un membre : nom ou adresse")}
              aria-label={t("Ajouter un membre")}
              contentBefore={<Icon name="contact-add" size={16} />}
              onChange={(_, d) => setQuery(d.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (candidates[0]) add(candidates[0].uid);
                else if (looksLikeAddress(typed)) add(`mailto:${typed}`);
              }}
            />
            {typed && (candidates.length > 0 || looksLikeAddress(typed)) && (
              <div className="group-candidates" role="listbox" aria-label={t("Contacts proposés")}>
                {candidates.map((c) => (
                  <button key={c.id} type="button" role="option" aria-selected={false} className="group-candidate" onClick={() => add(c.uid)}>
                    <span>{display(c)}</span>
                    <span className="muted">{c.emails[0] ?? t("sans adresse")}</span>
                  </button>
                ))}
                {candidates.length === 0 && (
                  <button type="button" role="option" aria-selected={false} className="group-candidate" onClick={() => add(`mailto:${typed}`)}>
                    {t("Ajouter l'adresse {email}", { email: typed })}
                  </button>
                )}
              </div>
            )}
          </div>
          {members.length === 0 && <p className="muted">{t("Aucun membre pour l'instant.")}</p>}
          <ul className="group-member-list">
            {members.map((m) => (
              <li key={m.ref} className="group-member">
                <span className="group-member-name">{m.contact ? display(m.contact) : (m.email ?? m.ref)}</span>
                {m.email ? (
                  m.contact && <span className="muted">{m.email}</span>
                ) : (
                  <span className="group-member-problem">
                    <Icon name="warning" size={16} /> {m.problem === "missing" ? t("fiche introuvable") : t("sans adresse")}
                  </span>
                )}
                <Button
                  size="small"
                  appearance="subtle"
                  icon={<Icon name="close" size={16} />}
                  aria-label={t("Retirer {name} du groupe", { name: m.contact ? display(m.contact) : (m.email ?? m.ref) })}
                  title={t("Retirer du groupe")}
                  onClick={() => remove(m.ref)}
                />
              </li>
            ))}
          </ul>
        </div>
      </Field>
    </div>
  );
}
