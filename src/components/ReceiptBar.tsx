// Demande d'accusé de lecture (lot AR) : bandeau du volet de lecture, avec
// « Envoyer l'accusé » et « Ignorer » (le message est marqué dans les deux cas).
import { Button } from "@fluentui/react-components";
import { LibrixSpinner } from "./LibrixSpinner";
import { Icon } from "../icons";
import { useState } from "react";
import { t } from "../i18n";

export function ReceiptBar({
  to,
  check,
  onAnswer,
}: {
  to: string;
  /** Raison d'être prudent (`return-path`, `several`, `unverified`), vide sinon. */
  check?: string;
  onAnswer: (send: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const answer = async (send: boolean) => {
    setBusy(true);
    try {
      await onAnswer(send);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={check ? "signature-bar signature-warning" : "signature-bar"} role="status">
      <div className="signature-line">
        <Icon name="read-receipt" />
        <span className="signature-text">
          {t("L'expéditeur demande un accusé de lecture, à envoyer à {address}.", { address: to })}
          {check === "return-path" && ` ${t("Cette adresse n'est pas celle qui a envoyé le message.")}`}
          {check === "several" && ` ${t("La demande vise plusieurs adresses.")}`}
          {check === "unverified" && ` ${t("Le serveur de réception n'a pas pu authentifier l'expéditeur.")}`}
        </span>
        {busy ? (
          <LibrixSpinner size={16} aria-label={t("Envoi en cours…")} />
        ) : (
          <>
            <Button size="small" appearance="primary" onClick={() => void answer(true)}>
              {t("Envoyer l'accusé")}
            </Button>
            <Button size="small" onClick={() => void answer(false)}>
              {t("Ignorer")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
