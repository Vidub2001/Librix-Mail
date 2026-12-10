import { Icon, type IconName } from "../icons";

/** Icône et couleur selon le type de fichier (cartes de pièces jointes). */
export function FileTypeIcon({ name, contentType }: { name: string; contentType: string }) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const t = contentType.toLowerCase();
  const pick = (): [IconName, string] => {
    if (t === "application/pdf" || ext === "pdf") return ["file-text", "#c4314b"];
    if (t.startsWith("image/")) return ["file-image", "#8764b8"];
    if (t.startsWith("video/")) return ["file-video", "#ca5010"];
    if (t === "message/rfc822" || ext === "eml") return ["mail", "#0f6cbd"];
    if (t === "text/calendar" || ext === "ics") return ["calendar", "#0f6cbd"];
    if (["xls", "xlsx", "ods", "csv"].includes(ext)) return ["file-sheet", "#107c41"];
    if (["ppt", "pptx", "odp"].includes(ext)) return ["file-slides", "#c43e1c"];
    if (["doc", "docx", "odt", "rtf"].includes(ext)) return ["file-text", "#185abd"];
    if (["zip", "7z", "rar", "gz", "tgz", "xz", "bz2", "tar"].includes(ext)) return ["file-archive", "#986f0b"];
    if (t.startsWith("text/")) return ["file-text", "#616161"];
    return ["file", "#616161"];
  };
  const [icon, color] = pick();
  return <Icon name={icon} size={24} className="file-icon" style={{ color }} />;
}
