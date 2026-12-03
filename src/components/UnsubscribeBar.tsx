// Désabonnement d'une liste (lot DS) : bandeau du volet de lecture et de la
// fenêtre de message. En un clic : aussitôt ; par courrier ou par lien : après
// confirmation, qui dit à qui le message part ou quel site s'ouvre.
import { Button } from "@fluentui/react-components";
import { LibrixSpinner } from "./LibrixSpinner";
import { MailProhibited20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { t } from "../i18n";
import { unsubscribeTarget, type UnsubscribeWay } from "../unsubscribe";

export function UnsubscribeBar({ way, to, onConfirm }: { way: UnsubscribeWay; to: string; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  const target = unsubscribeTarget(way, to);
  const text = !confirming
    ? t("Ce message vient d'une liste de diffusion qui permet de se désabonner.")
    : way === "mail"
      ? t("Un message de désabonnement va partir vers {address}, depuis ce compte.", { address: target })
      : t("La page de désabonnement de {site} va s'ouvrir dans le navigateur.", { site: target });
  return (
    <div className="signature-bar" role="status">
      <div className="signature-line">
        <MailProhibited20Regular />
        <span className="signature-text">{text}</span>
        {busy ? (
          <LibrixSpinner size={16} />
        ) : confirming ? (
          <>
            <Button size="small" appearance="primary" onClick={() => void go()}>
              {way === "mail" ? t("Envoyer") : t("Ouvrir")}
            </Button>
            <Button size="small" onClick={() => setConfirming(false)}>
              {t("Annuler")}
            </Button>
          </>
        ) : (
          <Button size="small" onClick={() => (way === "one-click" ? void go() : setConfirming(true))}>
            {t("Se désabonner")}
          </Button>
        )}
      </div>
    </div>
  );
}
