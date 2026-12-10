// Paramètres › Absence (lot AB) : réponse automatique d'absence de chaque
// compte, écrite sur son serveur (script Sieve par ManageSieve). Si le
// serveur n'offre pas ce service, Librix Mail répond lui-même tant qu'il est
// ouvert (lot AC), une fois par expéditeur, à ses seuls correspondants.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Textarea,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { useEffect, useState } from "react";
import { api } from "../api";
import { DEFAULT_ABSENCE, noteAbsence } from "../absence";
import { LibrixSpinner } from "./LibrixSpinner";
import { locale, t } from "../i18n";
import type { Absence, AbsenceMode, AbsenceState, Account } from "../types";
import { ActionButtons } from "./ActionButtons";

/** Ce que dit l'enregistrement : absence arrêtée, ou qui répond, et comment. */
function savedNotice(s: AbsenceState, enabled: boolean): string {
  if (s.responder === "app") return enabled ? t("Absence enregistrée : Librix Mail répondra tant qu'il reste ouvert.") : t("Absence arrêtée.");
  if (!enabled) return s.otherActive ? t("Absence arrêtée. Le script « {name} » est de nouveau actif.", { name: s.otherActive }) : t("Absence arrêtée.");
  if (s.active) return t("Absence enregistrée sur le serveur.");
  return t("Script déposé sans être activé : incluez-le dans « {name} » pour qu'il réponde.", { name: s.otherActive });
}

export function AbsenceSection({ accounts }: { accounts: Account[] }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [state, setState] = useState<AbsenceState | null>(null);
  const [absence, setAbsence] = useState<Absence>(DEFAULT_ABSENCE);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Autre script actif : Librix Mail demande avant d'y toucher. */
  const [conflict, setConflict] = useState<string | null>(null);

  const accept = (s: AbsenceState) => {
    setState(s);
    setAbsence({ ...DEFAULT_ABSENCE, ...s.absence, days: s.absence.days || DEFAULT_ABSENCE.days });
    noteAbsence(accountId, s.available ? s.absence : null, s.active);
  };

  useEffect(() => {
    if (!accountId) return;
    let live = true;
    setLoading(true);
    setState(null);
    setError(null);
    setNotice(null);
    api.absenceGet(accountId).then(
      (s) => live && accept(s),
      (e) => live && setError(String(e)),
    ).finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const change = (patch: Partial<Absence>) => setAbsence((a) => ({ ...a, ...patch }));

  const save = async (mode: AbsenceMode) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const s = await api.absenceSet(accountId, absence, mode);
      // Un autre script est actif et rien n'a été écrit : la question est posée.
      if (mode === "ask" && absence.enabled && !s.active && s.otherActive) {
        setConflict(s.otherActive);
        return;
      }
      accept(s);
      setNotice(savedNotice(s, absence.enabled));
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-pane compact">
      <h3 className="settings-pane-title section-title">{t("Absence")}</h3>
      <div className="about-scroll">
        <p className="muted">
          {t(
            "Réponse envoyée par le serveur à chaque expéditeur, même quand Librix Mail est fermé. Elle est écrite sur le serveur du compte (Sieve) ; s'il ne propose pas ce service, Librix Mail répond lui-même.",
          )}
        </p>
        <Field label={t("Compte")} orientation="horizontal">
          <Select value={accountId} onChange={(_, d) => setAccountId(d.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        {loading && <LibrixSpinner size={20} label={t("Lecture sur le serveur…")} />}
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        {state && !state.available && (
          <MessageBar intent="info">
            <MessageBarBody>{state.reason}</MessageBarBody>
          </MessageBar>
        )}
        {state?.responder === "app" && (
          <MessageBar intent="warning">
            <MessageBarBody>
              {state.reason}{" "}
              {t(
                "Librix Mail répond donc lui-même, seulement tant que cet ordinateur est allumé et Librix Mail ouvert (même réduit dans la barre des tâches).",
              )}
            </MessageBarBody>
          </MessageBar>
        )}
        {state?.available && (
          <fieldset className="account-fieldset absence-fieldset">
            <legend>{t("Réponse automatique")}</legend>
            <Switch checked={absence.enabled} label={t("Répondre automatiquement aux messages reçus")} onChange={(_, d) => change({ enabled: d.checked })} />
            {state.responder !== "api" && (
              <Field
                label={t("Objet")}
                hint={state.responder === "app" ? t("Vide : « Réponse automatique : » suivi de l'objet reçu.") : t("Vide : « Réponse automatique » selon le serveur.")}
              >
                <Input value={absence.subject} maxLength={200} onChange={(_, d) => change({ subject: d.value })} />
              </Field>
            )}
            <Field label={t("Message")} required={absence.enabled}>
              <Textarea value={absence.message} rows={6} resize="vertical" maxLength={10_000} onChange={(_, d) => change({ message: d.value })} />
            </Field>
            <div className="absence-dates">
              <Field label={t("Premier jour (facultatif)")}>
                <Input type="date" value={absence.start} onChange={(_, d) => change({ start: d.value })} />
              </Field>
              <Field label={t("Dernier jour (facultatif)")}>
                <Input type="date" value={absence.end} min={absence.start || undefined} onChange={(_, d) => change({ end: d.value })} />
              </Field>
            </div>
            {state.responder === "app" ? (
              <p className="muted">
                {t("Une seule réponse par expéditeur pendant toute l'absence, seulement à vos contacts et aux adresses auxquelles vous avez déjà écrit. Une copie est gardée dans « Éléments envoyés ».")}
              </p>
            ) : (
              <>
                <Field label={t("Répondre à")}>
                  <RadioGroup value={absence.contactsOnly ? "contacts" : "all"} onChange={(_, d) => change({ contactsOnly: d.value === "contacts" })}>
                    <Radio value="all" label={t("Tous les expéditeurs")} />
                    <Radio
                      value="contacts"
                      label={state.responder === "api" ? t("Mes contacts Outlook.com seulement") : t("Mes contacts seulement (adresses du carnet au moment de l'enregistrement)")}
                    />
                  </RadioGroup>
                </Field>
                {state.responder === "api" ? (
                  <p className="muted">{t("Outlook.com répond une fois à chaque expéditeur, même quand Librix Mail est fermé.")}</p>
                ) : (
                  <Field label={t("Une seule réponse par expéditeur tous les")} orientation="horizontal">
                    <Input
                      type="number"
                      min={1}
                      max={30}
                      value={String(absence.days)}
                      contentAfter={<span className="muted">{t("jours")}</span>}
                      onChange={(_, d) => change({ days: Math.min(30, Math.max(1, Number(d.value) || 1)) })}
                    />
                  </Field>
                )}
              </>
            )}
            {notice && (
              <MessageBar intent="success">
                <MessageBarBody>{notice}</MessageBarBody>
              </MessageBar>
            )}
            <div className="absence-actions">
              <Button appearance="primary" icon={saving ? <LibrixSpinner size={16} aria-label={t("Enregistrement…")} /> : <Icon name="save" />} disabled={saving} onClick={() => void save("ask")}>
                {state.responder === "app" ? t("Enregistrer") : t("Enregistrer sur le serveur")}
              </Button>
            </div>
          </fieldset>
        )}
        {state?.responder === "app" && state.replied.length > 0 && (
          <fieldset className="account-fieldset absence-fieldset">
            <legend>{t("Réponses envoyées ({count})", { count: state.replied.length })}</legend>
            <ul className="absence-replied">
              {state.replied.map((r) => (
                <li key={r.email}>
                  <span>{r.name ? `${r.name} <${r.email}>` : r.email}</span>
                  <span className="muted">{new Date(r.at * 1000).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</span>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </div>
      {conflict && (
        <Dialog open onOpenChange={(_, d) => !d.open && setConflict(null)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Un autre script de tri est actif")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">
                  {t(
                    "Le script « {name} » est actif sur ce serveur (règles de tri, ou absence réglée ailleurs). Librix Mail ne le modifie pas et ne le supprime pas.",
                    { name: conflict },
                  )}
                </p>
                <p className="dialog-text">
                  {t(
                    "Prendre sa place : l'absence répond, mais les règles de « {name} » ne s'appliquent plus jusqu'à la fin de l'absence, où il est réactivé. Déposer seulement : ajoutez vous-même la ligne include :personal \"librixmail\"; à votre script.",
                    { name: conflict },
                  )}
                </p>
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button
                    appearance="primary"
                    onClick={() => {
                      setConflict(null);
                      void save("take-over");
                    }}
                  >
                    {t("Prendre sa place")}
                  </Button>
                  <Button
                    onClick={() => {
                      setConflict(null);
                      void save("store-only");
                    }}
                  >
                    {t("Déposer seulement")}
                  </Button>
                  <Button appearance="subtle" onClick={() => setConflict(null)}>
                    {t("Annuler")}
                  </Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </div>
  );
}
