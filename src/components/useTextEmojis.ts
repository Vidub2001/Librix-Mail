// Conversion à la saisie des émoticônes tapées en texte (lot EM2) : `:)`
// devient 🙂 au moment où l'on tape l'espace, la ponctuation ou Entrée qui
// suit, seulement dans le corps d'un message, jamais dans un lien, une
// citation ni une signature, ni dans du texte collé. Retour arrière juste
// après, ou Ctrl+Z, rend le texte tapé. La liste et la règle sont dans
// emoji-text.ts (tests unitaires) ; ce crochet, lié à l'éditeur, est essayé
// par les tests d'interface.
import { useEffect, type RefObject } from "react";
import { isTrigger, plainSpaces, textEmojiAt } from "../emoji-text";
import { loadSettings } from "../settings";

/**
 * Dernière conversion, annulable par Retour arrière tant qu'on n'a rien tapé
 * d'autre : texte inséré (émoticône et caractère tapé), et texte d'origine.
 * Le moteur d'édition peut changer l'espace tapée en espace insécable, ou
 * redécouper le texte : seul le texte avant le curseur est comparé.
 */
interface Conversion {
  emoji: string;
  inserted: string;
  typed: string;
}


/** Conversion à la saisie dans `editor` (le corps du message), si le réglage le permet. */
export function useTextEmojis(editor: RefObject<HTMLElement>): void {
  useEffect(() => {
    const el = editor.current;
    if (!el) return;
    let last: Conversion | null = null;

    const onBeforeInput = (e: InputEvent) => {
      last = null;
      const text = e.inputType === "insertText" ? (e.data ?? "") : "";
      const enter = e.inputType === "insertParagraph" || e.inputType === "insertLineBreak";
      if (!enter && !isTrigger(text)) return;
      if (!loadSettings().emojiTyping) return;
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      if (!sel || !sel.isCollapsed || !(node instanceof Text) || !el.contains(node)) return;
      if (node.parentElement?.closest("a, blockquote, [data-signature]")) return;
      const offset = sel.anchorOffset;
      const hit = textEmojiAt(node.data.slice(0, offset));
      if (!hit) return;
      e.preventDefault();
      const range = document.createRange();
      range.setStart(node, offset - hit.token.length);
      range.setEnd(node, offset);
      sel.removeAllRanges();
      sel.addRange(range);
      // Par les commandes d'édition : Ctrl+Z rend le texte tapé.
      document.execCommand("insertText", false, hit.emoji + text);
      if (enter) {
        document.execCommand(e.inputType, false);
        return;
      }
      last = { emoji: hit.emoji, inserted: hit.emoji + text, typed: hit.token + text };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const conversion = last;
      if (e.key !== "Backspace" || !conversion) {
        if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) last = null;
        return;
      }
      last = null;
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
      // Sélectionne, vers l'arrière, l'émoticône et le caractère tapé, par
      // caractères affichés (une émoticône peut en compter plusieurs en
      // mémoire) : WebKitGTK comme Chromium.
      // L'émoticône, puis le caractère tapé s'il y en a un.
      const graphemes = conversion.inserted === conversion.emoji ? 1 : 2;
      for (let i = 0; i < graphemes; i++) sel.modify("extend", "backward", "character");
      if (plainSpaces(sel.toString()) !== plainSpaces(conversion.inserted)) {
        // Pas la conversion (texte changé) : curseur remis, Retour arrière normal.
        sel.collapseToEnd();
        return;
      }
      e.preventDefault();
      document.execCommand("insertText", false, conversion.typed);
    };

    const forget = () => {
      last = null;
    };

    el.addEventListener("beforeinput", onBeforeInput);
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("mousedown", forget);
    return () => {
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("mousedown", forget);
    };
  }, [editor]);
}
