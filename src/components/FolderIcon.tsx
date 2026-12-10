import { Icon } from "../icons";
import type { FolderRole } from "../types";

export function FolderIcon({ role }: { role: FolderRole }) {
  switch (role) {
    case "inbox":
      return <Icon name="inbox" />;
    case "drafts":
      return <Icon name="drafts" />;
    case "sent":
      return <Icon name="sent" />;
    case "archive":
      return <Icon name="archive" />;
    case "trash":
      return <Icon name="delete" />;
    case "junk":
      return <Icon name="warning" />;
    default:
      return <Icon name="folder" />;
  }
}
