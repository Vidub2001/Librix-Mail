// Paramètres › Courrier › Courrier indésirable (lots SP2, SP3) : où en est
// l'apprentissage, tri automatique, sensibilité, comptes exclus, et « Oublier
// l'apprentissage ».
import { Button, Checkbox, MessageBar, MessageBarBody, Select } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import type { MailSettings } from "../settings";
import type { Account, JunkSensitivity, JunkStatus } from "../types";

const SENSITIVITIES: { value: JunkSensitivity; label: () => string }[] = [
  { value: "careful", label: () => t("Prudente : seulement les indésirables évidents") },
  { value: "normal", label: () => t("Normale") },
  { value: "strict", label: () => t("Stricte : davantage de messages classés") },
];

export function JunkSettings({
  accounts,
  settings,
  update,
}: {
  accounts: Account[];
  settings: MailSettings;
  update: (patch: Partial<MailSettings>) => void;
}) {
  const [status, setStatus] = useState<JunkStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .junkStatus()
      .then((s) => !cancelled && setStatus(s))
      .catch((e: unknown) => !cancelled && setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const forget = async () => {
    setConfirming(false);
    setError(null);
    try {
      setStatus(await api.junkForget());
      // Le tri reviendra de lui-même quand le filtre aura de nouveau assez appris.
      update({ junkAuto: null });
    } catch (e) {
      setError(String(e));
    }
  };

  const [learning, setLearning] = useState(false);
  const bootstrap = async () => {
    setLearning(true);
    setError(null);
    try {
      setStatus(await api.junkBootstrap());
    } catch (e) {
      setError(String(e));
    } finally {
      setLearning(false);
    }
  };

  const auto = settings.junkAuto !== false;
  const excluded = new Set(settings.junkExcluded);

  return (
    <fieldset className="account-fieldset">
      <legend>{t("Courrier indésirable")}</legend>
      <p className="muted settings-hint">
        {status
          ? t("Appris de vos signalements : {spam} indésirables et {ham} messages légitimes ({needed} de chaque avant le tri automatique).", {
              spam: status.spam,
              ham: status.ham,
              needed: status.needed,
            })
          : t("Chargement…")}{" "}
        {t("Tout reste sur cet ordinateur, dans le cache chiffré.")}
      </p>
      <p className="muted settings-hint">
        {t("« Apprendre de mes dossiers » lit vos dossiers d'indésirables et les messages lus de vos boîtes de réception, sans rien déplacer.")}
      </p>
      <Checkbox
        checked={auto}
        onChange={(_, d) => update({ junkAuto: d.checked === true })}
        label={t("Trier automatiquement les nouveaux messages indésirables")}
      />
      {auto && (
        <>
          <div className="inline-setting">
            <label htmlFor="junk-sensitivity">{t("Sensibilité")}</label>
            <Select
              id="junk-sensitivity"
              value={settings.junkSensitivity}
              onChange={(_, d) => update({ junkSensitivity: d.value as JunkSensitivity })}
            >
              {SENSITIVITIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label()}
                </option>
              ))}
            </Select>
          </div>
          {accounts.length > 1 && (
            <div role="group" aria-label={t("Comptes triés")} className="junk-accounts">
              {accounts.map((a) => (
                <Checkbox
                  key={a.id}
                  checked={!excluded.has(a.id)}
                  onChange={(_, d) =>
                    update({
                      junkExcluded: d.checked === true ? settings.junkExcluded.filter((id) => id !== a.id) : [...settings.junkExcluded, a.id],
                    })
                  }
                  label={t("Trier {account}", { account: a.name })}
                />
              ))}
            </div>
          )}
          <p className="muted settings-hint">
            {t("Jamais supprimés, seulement déplacés : vos contacts, les adresses à qui vous avez écrit et les messages signés et vérifiés ne sont jamais classés. Vos règles passent avant.")}
          </p>
        </>
      )}
      <div className="junk-forget">
        {confirming ? (
          <>
            <span>{t("Oublier tout ce que le filtre a appris de vos signalements ?")}</span>
            <Button appearance="primary" onClick={() => void forget()}>
              {t("Oublier")}
            </Button>
            <Button onClick={() => setConfirming(false)}>{t("Annuler")}</Button>
          </>
        ) : (
          <>
            <Button disabled={!status || learning} onClick={() => void bootstrap()}>
              {learning ? t("Apprentissage…") : t("Apprendre de mes dossiers")}
            </Button>
            <Button disabled={!status || status.spam + status.ham === 0} onClick={() => setConfirming(true)}>
              {t("Oublier l'apprentissage")}
            </Button>
          </>
        )}
      </div>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
    </fieldset>
  );
}
