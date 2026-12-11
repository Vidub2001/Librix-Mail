// Agenda : vues semaine, mois et année ; à gauche, les agendas
// affichés (cases à cocher) et leur couleur.
import { formatHour, formatTime, useGeneral } from "../general";
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Popover,
  PopoverSurface,
  PopoverTrigger,
} from "@fluentui/react-components";
import { ActionButtons } from "./ActionButtons";
import { asksScope, movedEvent, type MoveScope } from "../event-move";
import { Icon } from "../icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import {
  addDays,
  atMinute,
  busyDays as busyDaysIn,
  dayDiff,
  durationMs,
  instant,
  minuteOfDay,
  occurrences,
  weekNumber,
  weekStart,
  type Occurrence,
} from "../calendar";
import type { Account, CalEvent, PimCollection } from "../types";
import { EventDialog, type EventDraft } from "./EventDialog";
import { EventSheet } from "./EventSheet";
import { PimTransfer } from "./PimTransfer";
import { allDeclined, isInvited } from "../invites";
import { ContextMenu, menuTriggers, type ContextMenuItem } from "./ContextMenu";
import { MiniMonths } from "./MiniMonths";
import { colorName } from "../colors";
import { locale, t } from "../i18n";
import { LibrixSpinner } from "./LibrixSpinner";
import { TasksPanel } from "./TasksPanel";
import { holdsEvents } from "../tasks";
import {
  PALETTE,
  calendarColor,
  defaultColors,
  loadCalendarPrefs,
  saveCalendarPrefs,
  type CalendarPrefs,
} from "../calendar-prefs";

interface Props {
  accounts: Account[];
  notify: (title: string, body?: string, intent?: "success" | "error" | "info") => void;
  version: number;
  syncing: boolean;
  onSync: () => void;
  /** Jour à afficher à l'ouverture (clic dans la colonne Agenda, lot AG) ; sinon aujourd'hui. */
  startDay?: number;
}


/** Hauteur d'une heure selon l'échelle : chaque case reste assez haute pour être visée. */
const hourHeight = (scale: number) => (scale >= 30 ? 48 : scale === 15 ? 80 : 108);
const DAY_MS = 86_400_000;

const dayName = new Intl.DateTimeFormat(locale(), { weekday: "long" });
const dayShort = new Intl.DateTimeFormat(locale(), { weekday: "short" });
const monthName = new Intl.DateTimeFormat(locale(), { month: "long" });
const monthYear = new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" });
/** Période de la vue semaine : « 3 – 9 novembre 2026 », « November 3 – 9, 2026 ». */
const dayRange = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric" });
const dayRangeShort = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" });
const dayMonthShort = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" });
const hourFmt = { format: (d: Date | number) => formatTime(d) };
/** Noms courts des jours (index 0 = dimanche) ; le 1er janvier 2023 est un dimanche. */
const WEEKDAY_NAMES = (() => {
  const f = new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2023, 0, 1 + i))));
})();
/** Noms des jours dans l'ordre de la semaine choisie. */
const weekdays = (first: number) => Array.from({ length: 7 }, (_, i) => WEEKDAY_NAMES[(first + i) % 7]);

// ------------------------------------------------------------------ outils

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const firstOfMonth = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const addMonths = (t: number, n: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
};
/** Rang du jour de `t` à partir du jour `from` (minuit local), changements d'heure compris. */
const dayIndex = (from: number, t: number) => Math.round((startOfDay(t) - from) / DAY_MS);
const isAllDay = (o: Occurrence) => o.allDay || o.end - o.start >= DAY_MS;

/** Colonnes côte à côte pour les rendez-vous qui se chevauchent. */
function layout(items: Occurrence[]): { o: Occurrence; col: number; cols: number }[] {
  const out: { o: Occurrence; col: number; cols: number }[] = [];
  let cluster: { o: Occurrence; col: number; cols: number }[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    cluster.forEach((c) => (c.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const o of items) {
    if (o.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => c.o.end > o.start).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ o, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, o.end);
  }
  if (cluster.length) flush();
  return out;
}

// ------------------------------------------------------------------ vue

export function CalendarView({ accounts, notify, version, syncing, onSync, startDay }: Props) {
  // Formats, premier jour, échelle, numéros de semaine (Paramètres › Agenda).
  const general = useGeneral();
  const firstDay = general.weekStart;
  const scale = general.timeScale;
  const WEEKDAYS = weekdays(firstDay);
  const weekNo = (t: number) => weekNumber(t, firstDay, general.firstWeek);
  const [prefs, setPrefs] = useState<CalendarPrefs>(loadCalendarPrefs);
  const [cursor, setCursor] = useState(() => startOfDay(startDay ?? Date.now()));
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const [calendars, setCalendars] = useState<PimCollection[]>([]);
  const [dialog, setDialog] = useState<EventDraft | null>(null);
  /** Fiche passée à l'éditeur (« Modifier ») ; chaque rendez-vous ouvert repart de sa fiche. */
  const [editing, setEditing] = useState(false);
  /** « Modifier » du menu contextuel : la fiche s'ouvre directement sur l'éditeur. */
  const editNext = useRef(false);
  useEffect(() => {
    setEditing(editNext.current);
    editNext.current = false;
  }, [dialog]);
  /** Menu contextuel d'un rendez-vous (lot IF3). */
  const [eventMenu, setEventMenu] = useState<{ o: Occurrence; x: number; y: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const mode = prefs.mode;
  // Vue semaine : 8 h – 20 h, ou la journée entière (bouton « Journée entière », lot AGD).
  const DAY_FROM = prefs.fullDay ? 0 : 8;
  const DAY_TO = prefs.fullDay ? 24 : 20;
  /** Hauteur de la zone des heures de la vue semaine, suivie quand la fenêtre change. */
  const [scrollHeight, setScrollHeight] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (mode !== "week" || !el) return;
    const watch = new ResizeObserver(() => setScrollHeight(el.clientHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, [mode]);
  /**
   * Hauteur d'une heure : la plage affichée remplit toute la hauteur de la
   * fenêtre (lot AGD) ; jamais moins que la hauteur réglée par l'échelle en
   * journée entière (les cases restent visables), ni moins de 28 px en 8 h – 20 h.
   */
  const fitted = scrollHeight > 0 ? (scrollHeight - 1) / (DAY_TO - DAY_FROM) : 0;
  const HOUR_PX = prefs.fullDay ? Math.max(hourHeight(scale), fitted) : Math.max(28, fitted || hourHeight(scale));
  // Mini-mois de gauche : décalage par rapport au mois en cours.
  const [miniOffset, setMiniOffset] = useState(0);
  // Créneau en cours de sélection à la souris (vue semaine), en minutes depuis minuit.
  const [drag, setDrag] = useState<{ day: number; anchor: number; from: number; to: number; keep: boolean } | null>(null);
  /**
   * Case choisie d'un clic (lot IF2) : elle reste marquée ; Entrée ou un
   * double-clic dessus ouvre le nouveau rendez-vous. Glisser sur plusieurs
   * cases ouvre le rendez-vous sans attendre. `from` et `to` en minutes
   * depuis minuit ; absents pour une journée entière (vue Mois).
   */
  const [picked, setPicked] = useState<{ day: number; from?: number; to?: number } | null>(null);
  /**
   * Rendez-vous déplacé à la souris (lot AGD) : `kind` dit la vue et la
   * zone (heures de la semaine, bandeau « Journée », grille du mois) ;
   * `target` est le nouveau début, null tant que la souris n'a pas bougé.
   */
  const [moving, setMoving] = useState<{
    o: Occurrence;
    kind: "timed" | "allday" | "month";
    x0: number;
    y0: number;
    /** Heures : minutes entre le haut du rendez-vous et la souris. Autres : jour ou colonne de départ. */
    grab: number;
    started: boolean;
    target: number | null;
  } | null>(null);
  /** Un déplacement vient de finir : le clic qui suit n'ouvre pas la fiche. */
  const justMoved = useRef(false);
  /** Occurrence d'une série à modifier : « Cette occurrence » ou « Toute la série » ? (lot AGD) */
  const [editScope, setEditScope] = useState<Occurrence | null>(null);
  /** Occurrence d'une série déplacée : « Cette occurrence » ou « Toute la série » ? */
  const [askScope, setAskScope] = useState<{ o: Occurrence; start: number } | null>(null);

  const updatePrefs = (patch: Partial<CalendarPrefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      saveCalendarPrefs(next);
      return next;
    });

  const reload = async () => {
    const [list, collections] = await Promise.all([api.events(), api.pimCollections()]);
    // Invitations refusées : gardées sur le serveur (le supprimer enverrait un
    // second refus), mais plus affichées, comme dans Thunderbird (lot H1b).
    const emails = accounts.map((a) => a.email);
    setEvents(list.filter((e) => !allDeclined(e, emails)));
    // Listes de tâches seules (lot TA) : pas proposées pour les rendez-vous.
    setCalendars(collections.filter((c) => c.kind === "calendar" && holdsEvents(c)));
  };

  useEffect(() => {
    reload().catch((e) => notify(t("Agenda illisible"), String(e), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Vue semaine : journée entière, début de journée visible (7 h) ; 8 h – 20 h, depuis le haut.
  useEffect(() => {
    if (mode === "week" && scroller.current) scroller.current.scrollTop = prefs.fullDay ? 7 * HOUR_PX : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, events === null, HOUR_PX, prefs.fullDay]);

  const accountName = (id: string) => (id === "local" ? t("Sur cet ordinateur") : (accounts.find((a) => a.id === id)?.name ?? id));
  const defaults = useMemo(() => defaultColors(calendars, accounts, prefs.colors), [calendars, accounts, prefs.colors]);

  const colorFor = (url: string, account: string) => calendarColor(url, account, prefs.colors, defaults, accounts);
  const colorOf = (o: Occurrence) => colorFor(o.event.calendar, o.event.source);
  /** Infobulle d'un rendez-vous, avec le nom de son agenda : la couleur seule ne le dit pas (lot IF5). */
  const tipOf = (o: Occurrence, text: string) => {
    const name = calendars.find((cal) => cal.url === o.event.calendar)?.name;
    return name ? `${text} · ${name}` : text;
  };

  // Période affichée.
  const [from, to] = useMemo(() => {
    if (mode === "week") return [weekStart(cursor, firstDay), addDays(weekStart(cursor, firstDay), 7)];
    if (mode === "month") {
      const start = weekStart(firstOfMonth(cursor), firstDay);
      return [start, addDays(start, 42)];
    }
    const y = new Date(cursor).getFullYear();
    return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()];
  }, [mode, cursor, firstDay]);

  const hidden = useMemo(() => new Set(prefs.hidden), [prefs.hidden]);
  const visible = useMemo(
    () => occurrences((events ?? []).filter((e) => !hidden.has(e.calendar)), from, to),
    [events, hidden, from, to],
  );

  // Échap : abandonne le créneau en cours de sélection.
  useEffect(() => {
    if (!drag) return;
    const cancel = (e: KeyboardEvent) => e.key === "Escape" && setDrag(null);
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [drag]);

  // Créneau choisi : Entrée ouvre le nouveau rendez-vous, Échap l'oublie. Pas
  // quand la touche s'adresse à un bouton, à un champ, à un dialogue ou à un menu.
  useEffect(() => {
    if (!picked || dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("button, a, input, textarea, select, [role='dialog'], [role='menu']")) return;
      if (e.key === "Escape") setPicked(null);
      else if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        createPicked(picked);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Un créneau choisi ne vaut que pour la période et la vue affichées.
  useEffect(() => setPicked(null), [from, to, prefs.mode]);

  // Mini-mois : le mois en cours (décalable) et les deux suivants, avec leurs jours occupés.
  const miniFirst = addMonths(firstOfMonth(now), miniOffset);
  const miniMonths = [0, 1, 2].map((i) => addMonths(miniFirst, i));
  const busyDays = useMemo(() => {
    const start = weekStart(miniFirst, firstDay);
    const end = addDays(weekStart(addMonths(miniFirst, 3), firstDay), 7);
    return busyDaysIn(occurrences((events ?? []).filter((e) => !hidden.has(e.calendar)), start, end), start, end);
  }, [events, hidden, miniFirst, firstDay]);

  const move = (n: number) => {
    if (mode === "week") setCursor(addDays(cursor, 7 * n));
    else if (mode === "month") setCursor(addMonths(cursor, n));
    else setCursor(new Date(new Date(cursor).getFullYear() + n, 0, 1).getTime());
  };

  const title = (() => {
    if (mode === "month") return monthYear.format(cursor);
    if (mode === "year") return String(new Date(cursor).getFullYear());
    const range = dayRange.formatRange(new Date(from), new Date(addDays(from, 6)));
    return general.weekNumbers ? t("{range} · semaine {n}", { range, n: weekNo(from) }) : range;
  })();

  /** Titre abrégé pour une fenêtre étroite (lot IF4) : mois abrégés, sans le numéro de semaine (il est dans les mini-mois). */
  const shortTitle = (() => {
    if (mode !== "week") return title;
    const start = new Date(from);
    const end = new Date(addDays(from, 6));
    // Semaine à cheval sur deux années : l'année une seule fois, celle de la fin.
    if (start.getFullYear() !== end.getFullYear()) return `${dayMonthShort.format(start)} – ${dayRangeShort.format(end)}`;
    return dayRangeShort.formatRange(start, end);
  })();

  const visibleCalendars = calendars.filter((c) => !hidden.has(c.url));
  const defaultCalendar =
    visibleCalendars.find((c) => c.account !== "local")?.url ?? visibleCalendars[0]?.url ?? calendars[0]?.url ?? "local:calendar";

  /**
   * Occurrence d'une série : la série se modifie depuis cette occurrence ;
   * occurrence modifiée (`series` rempli) : elle seule se modifie. « Toute la
   * journée » vient de l'événement, pas de sa durée (24 h ou plus, F4).
   */
  /** Commandes du menu d'un rendez-vous : celles de sa fiche. Une invitation reçue ne se modifie pas. */
  const eventMenuItems = (o: Occurrence): ContextMenuItem[] => [
    { label: t("Ouvrir"), icon: <Icon name="calendar" size={16} />, onClick: () => openOccurrence(o) },
    {
      label: t("Modifier"),
      icon: <Icon name="edit" size={16} />,
      disabled: isInvited(o.series ?? o.event, accounts.map((a) => a.email)),
      onClick: () => requestEdit(o),
    },
  ];

  /** Ouvre l'éditeur sur `draft` (« Modifier »). */
  const editDraft = (o: Occurrence) => {
    editNext.current = true;
    setDialog({ occurrence: o, calendar: o.event.calendar, start: o.start, end: o.end, allDay: o.allDay });
  };

  /**
   * « Modifier » (lot AGD) : pour un rendez-vous d'une série, occurrence
   * modifiée ou non, la portée est demandée d'abord, comme pour supprimer.
   */
  const requestEdit = (o: Occurrence) => {
    if (o.series || asksScope(o)) setEditScope(o);
    else editDraft(o);
  };

  const editWithScope = (o: Occurrence, scope: MoveScope) => {
    setEditScope(null);
    if (scope === "one") {
      // Occurrence déjà modifiée : elle seule ; sinon, une occurrence modifiée à créer, à son horaire.
      if (o.series) editDraft(o);
      else editDraft({ ...o, event: movedEvent(o, o.start, "one"), series: o.event });
      return;
    }
    if (!o.series) {
      editDraft(o);
      return;
    }
    // Toute la série depuis une occurrence modifiée : la série, à la date d'origine de cette occurrence.
    const series = o.series;
    const origin = instant({ value: o.event.recurrenceId, tzid: o.event.start.tzid || series.start.tzid });
    const first = instant(series.start);
    const length = series.end.value ? instant(series.end) - first : durationMs(series.duration) || (series.allDay ? 86_400_000 : 3_600_000);
    editDraft({ key: `${series.id}${origin}`, event: series, start: origin, end: origin + length, allDay: series.allDay, occurrenceValue: o.occurrenceValue });
  };

  const openOccurrence = (o: Occurrence) => {
    setDialog({ occurrence: o, calendar: o.event.calendar, start: o.start, end: o.end, allDay: o.allDay });
  };

  /** Nouveau rendez-vous : `minute` depuis minuit (null : toute la journée) ; durée d'une case, 30 min au moins. */
  const createAt = (dayStart: number, minute: number | null) => {
    if (minute === null) {
      setDialog({ occurrence: null, calendar: defaultCalendar, start: dayStart, end: addDays(dayStart, 1), allDay: true });
      return;
    }
    const d = new Date(dayStart);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minute).getTime();
    setDialog({ occurrence: null, calendar: defaultCalendar, start, end: start + Math.max(scale, 30) * 60_000, allDay: false });
  };

  /** Nouveau rendez-vous sur le créneau choisi à la souris (minutes depuis minuit). */
  const createRange = (dayStart: number, from: number, to: number) => {
    setDialog({ occurrence: null, calendar: defaultCalendar, start: atMinute(dayStart, from), end: atMinute(dayStart, to), allDay: false });
  };

  /** Nouveau rendez-vous sur le créneau choisi, qui cesse d'être marqué. */
  const createPicked = (slot: { day: number; from?: number; to?: number }) => {
    setPicked(null);
    if (slot.from === undefined || slot.to === undefined) createAt(slot.day, null);
    else createRange(slot.day, slot.from, slot.to);
  };

  /** Vrai si la minute tombe dans le créneau choisi de ce jour. */
  const inPicked = (day: number, minute: number) =>
    picked !== null && picked.day === day && picked.from !== undefined && picked.to !== undefined && minute >= picked.from && minute < picked.to;

  /** Case visée dans une colonne de jour, en minutes depuis minuit, selon l'échelle (10, 15, 30 ou 60 min). */
  const slotAt = (e: { clientY: number; currentTarget: HTMLElement }) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const slot = Math.floor((y / HOUR_PX) * (60 / scale));
    return Math.max(DAY_FROM * 60, Math.min(DAY_TO * 60 - scale, DAY_FROM * 60 + slot * scale));
  };

  // ---------------------------------------------------------------- déplacement à la souris (lot AGD)

  /** Élément `selector` portant `data-day` sous la souris, et son jour. */
  const dayUnder = (x: number, y: number, selector: string) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const host = el.closest<HTMLElement>(selector);
      if (host?.dataset.day) return { el: host, day: Number(host.dataset.day) };
    }
    return null;
  };
  /** Colonne (0 à 6) du bandeau « Journée » sous la souris. */
  const alldayColumn = (x: number, track: Element) => {
    const r = track.getBoundingClientRect();
    return Math.max(0, Math.min(6, Math.floor(((x - r.left) / r.width) * 7)));
  };

  /** Appui sur un rendez-vous : le déplacement commence si la souris bouge de quelques pixels. */
  const startMove = (e: React.PointerEvent<HTMLElement>, o: Occurrence, kind: "timed" | "allday" | "month", origin = 0) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const grab =
      kind === "timed"
        ? ((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR_PX) * 60
        : kind === "allday"
          ? alldayColumn(e.clientX, e.currentTarget.closest(".cal-allday-track") ?? e.currentTarget)
          : origin;
    setMoving({ o, kind, x0: e.clientX, y0: e.clientY, grab, started: false, target: null });
  };

  const dragMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!moving) return;
    if (!moving.started && Math.hypot(e.clientX - moving.x0, e.clientY - moving.y0) < 5) return;
    if (!moving.started && isInvited(moving.o.series ?? moving.o.event, accounts.map((a) => a.email))) {
      setMoving(null);
      notify(t("Rendez-vous non déplacé"), t("Seul l'organisateur peut déplacer ce rendez-vous."), "info");
      return;
    }
    let target = moving.target;
    if (moving.kind === "timed") {
      const hit = dayUnder(e.clientX, e.clientY, ".cal-day[data-day]");
      if (hit) {
        const y = e.clientY - hit.el.getBoundingClientRect().top;
        const minute = DAY_FROM * 60 + (y / HOUR_PX) * 60 - moving.grab;
        const snapped = Math.max(0, Math.min(24 * 60 - scale, Math.round(minute / scale) * scale));
        target = atMinute(hit.day, snapped);
      }
    } else if (moving.kind === "allday") {
      const track = document.querySelector(".cal-allday-track");
      if (track) target = addDays(startOfDay(moving.o.start), alldayColumn(e.clientX, track) - moving.grab);
    } else {
      const hit = dayUnder(e.clientX, e.clientY, ".cal-cell[data-day]");
      if (hit) {
        const days = dayDiff(moving.grab, hit.day);
        target = moving.o.allDay ? addDays(startOfDay(moving.o.start), days) : addDays(moving.o.start, days);
      }
    }
    setMoving({ ...moving, started: true, target });
  };

  const endMove = () => {
    const m = moving;
    setMoving(null);
    if (!m?.started) return;
    // Le clic qui suit le relâchement n'ouvre pas la fiche.
    justMoved.current = true;
    window.setTimeout(() => (justMoved.current = false), 0);
    if (m.target === null || m.target === m.o.start) return;
    if (asksScope(m.o)) setAskScope({ o: m.o, start: m.target });
    else void saveMove(m.o, m.target, "one");
  };

  const saveMove = async (o: Occurrence, start: number, scope: MoveScope) => {
    try {
      await api.saveEvent(movedEvent(o, start, scope), o.event.calendar);
      await reload();
      notify(t("Rendez-vous déplacé"), o.event.summary || t("(sans titre)"));
    } catch (e) {
      notify(t("Rendez-vous non déplacé"), String(e), "error");
    }
  };

  /** Gestionnaires d'un rendez-vous déplaçable ; le clic ouvre la fiche, sauf juste après un déplacement. */
  const movable = (o: Occurrence, kind: "timed" | "allday" | "month", origin = 0) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => startMove(e, o, kind, origin),
    onPointerMove: dragMove,
    onPointerUp: endMove,
    onPointerCancel: () => setMoving(null),
    onClick: () => !justMoved.current && openOccurrence(o),
  });
  const isMoving = (o: Occurrence) => !!moving?.started && moving.o.key === o.key;

  const openWeek = (day: number) => {
    setCursor(day);
    updatePrefs({ mode: "week" });
  };

  // ---------------------------------------------------------------- panneau des agendas

  const groups = useMemo(() => {
    const map = new Map<string, PimCollection[]>();
    for (const c of calendars) map.set(c.account, [...(map.get(c.account) ?? []), c]);
    // « Sur cet ordinateur » en dernier.
    return [...map.entries()].sort(([a], [b]) => (a === "local" ? 1 : b === "local" ? -1 : accountName(a).localeCompare(accountName(b), locale())));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendars, accounts]);

  const sidebar = (
    <aside className="cal-sidebar">
      <Button appearance="primary" icon={<Icon name="add" />} className="cal-new" onClick={() => createAt(startOfDay(Date.now()), Math.min(22, new Date().getHours() + 1) * 60)}>
        {t("Nouveau rendez-vous")}
      </Button>
      <MiniMonths
        months={miniMonths}
        firstDay={firstDay}
        weekdays={WEEKDAYS}
        weekNo={weekNo}
        now={now}
        shown={mode === "week" ? [from, to] : null}
        busy={busyDays}
        onPrevious={() => setMiniOffset((n) => n - 1)}
        onNext={() => setMiniOffset((n) => n + 1)}
        onPick={openWeek}
      />
      {groups.map(([account, list]) => (
        <div key={account} className="cal-group">
          <div className="cal-group-title">{accountName(account)}</div>
          {list.map((c) => {
            const color = colorFor(c.url, c.account);
            return (
              <div key={c.url} className="cal-item">
                <Checkbox
                  checked={!hidden.has(c.url)}
                  onChange={(_, d) =>
                    updatePrefs({ hidden: d.checked ? prefs.hidden.filter((u) => u !== c.url) : [...prefs.hidden, c.url] })
                  }
                  label={c.name}
                  className="cal-check"
                  style={{ ["--cal-color" as string]: color }}
                />
                <Popover positioning="below-end">
                  <PopoverTrigger disableButtonEnhancement>
                    <button type="button" className="cal-color" style={{ background: color }} title={t("Couleur")} aria-label={t("Couleur de {name}", { name: c.name })} />
                  </PopoverTrigger>
                  <PopoverSurface className="cal-palette">
                    {PALETTE.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={p === color ? "on" : undefined}
                        style={{ background: p }}
                        aria-label={colorName(p)}
                        title={colorName(p)}
                        onClick={() => updatePrefs({ colors: { ...prefs.colors, [c.url]: p } })}
                      />
                    ))}
                  </PopoverSurface>
                </Popover>
              </div>
            );
          })}
        </div>
      ))}
      <TasksPanel accounts={accounts} version={version} notify={notify} />
    </aside>
  );

  // ---------------------------------------------------------------- vue semaine

  const weekView = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    const allDay = visible.filter(isAllDay);
    const timed = visible.filter((o) => !isAllDay(o));
    return (
      <div className="cal-grid">
        <div className="cal-head">
          <div className="cal-gutter">
            {/* Fenêtre étroite : la bascule de la barre est masquée, celle-ci la remplace (lot AGD). */}
            <button
              type="button"
              className="cal-hours-corner"
              title={prefs.fullDay ? t("Afficher de {from} à {to}", { from: formatHour(8), to: formatHour(20) }) : t("Afficher la journée entière")}
              onClick={() => updatePrefs({ fullDay: !prefs.fullDay })}
            >
              {prefs.fullDay ? t("24 h") : t("Travail")}
            </button>
          </div>
          {days.map((d) => (
            <div key={d} className={sameDay(d, now) ? "cal-dayhead today" : "cal-dayhead"}>
              {/* Nom entier, ou abrégé quand les colonnes sont étroites (lot IF4). */}
              <span className="cal-dayname long">{dayName.format(d)}</span>
              <span className="cal-dayname short" aria-hidden>
                {dayShort.format(d)}
              </span>
              <span className="cal-daynum">{new Date(d).getDate()}</span>
            </div>
          ))}
        </div>
        <div className="cal-allday">
          <div className="cal-gutter muted">{t("Journée")}</div>
          <div className="cal-allday-track" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
            {allDay.map((o) => {
              // Colonnes d'après les dates du calendrier (jours de 23 ou 25 h au changement d'heure).
              const first = Math.max(0, dayIndex(from, Math.max(o.start, from)));
              const last = Math.min(6, dayIndex(from, Math.min(o.end, to) - 1));
              if (first > 6 || last < 0) return null;
              return (
                <button
                  key={o.key}
                  type="button"
                  className={isMoving(o) ? "cal-event allday moving" : "cal-event allday"}
                  style={{ gridColumn: `${first + 1} / ${Math.max(first, last) + 2}`, ["--event-color" as string]: colorOf(o) }}
                  {...movable(o, "allday")}
                  {...menuTriggers((x, y) => setEventMenu({ o, x, y }))}
                  title={tipOf(o, o.event.summary)}
                >
                  {o.event.summary || t("(sans titre)")}
                </button>
              );
            })}
            {(() => {
              // Rendez-vous « Journée » en cours de déplacement : sa place d'arrivée.
              if (!moving?.started || moving.kind !== "allday" || moving.target === null) return null;
              const o = moving.o;
              const length = Math.max(1, dayDiff(o.start, o.end));
              const first = Math.max(0, dayIndex(from, moving.target));
              const last = Math.min(6, first + length - 1);
              if (first > 6) return null;
              return (
                <div className="cal-event allday move-ghost" aria-hidden style={{ gridColumn: `${first + 1} / ${last + 2}`, ["--event-color" as string]: colorOf(o) }}>
                  {o.event.summary || t("(sans titre)")}
                </div>
              );
            })()}
          </div>
        </div>
        <div className="cal-scroll" ref={scroller}>
          {events === null && <LibrixSpinner className="list-loading" size={22} aria-label={t("Chargement")} />}
          <div className="cal-body" style={{ height: (DAY_TO - DAY_FROM) * HOUR_PX }}>
            <div className="cal-gutter cal-hours">
              {Array.from({ length: DAY_TO - DAY_FROM }, (_, i) => DAY_FROM + i).map((h) => (
                <span key={h} style={{ top: (h - DAY_FROM) * HOUR_PX }}>
                  {h > DAY_FROM ? formatHour(h) : ""}
                </span>
              ))}
            </div>
            {days.map((d) => {
              const dayEnd = addDays(d, 1);
              const inDay = timed.filter((o) => o.start < dayEnd && o.end > d);
              // 8 h – 20 h : les rendez-vous hors de la plage sont comptés et signalés en haut ou en bas.
              const before = inDay.filter((o) => minuteOfDay(o.end, d) <= DAY_FROM * 60).length;
              const after = inDay.filter((o) => minuteOfDay(o.start, d) >= DAY_TO * 60).length;
              const items = layout(inDay.filter((o) => minuteOfDay(o.end, d) > DAY_FROM * 60 && minuteOfDay(o.start, d) < DAY_TO * 60));
              return (
                <div
                  key={d}
                  data-day={d}
                  className="cal-day"
                  // Double-clic : nouveau rendez-vous sur le créneau choisi (le premier
                  // clic a choisi la case, ou gardé le créneau déjà choisi s'il est dedans).
                  onDoubleClick={(e) => {
                    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains("cal-selection")) return;
                    const m = slotAt(e);
                    if (picked && inPicked(d, m)) createPicked(picked);
                    else createAt(d, m);
                  }}
                  // Clic sur une case : elle est choisie et reste marquée ; Entrée ou un
                  // double-clic dessus ouvre le rendez-vous.
                  onPointerDown={(e) => {
                    if (e.button !== 0 || e.target !== e.currentTarget) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const m = slotAt(e);
                    setDrag({ day: d, anchor: m, from: m, to: m + scale, keep: inPicked(d, m) });
                  }}
                  onPointerMove={(e) => {
                    if (!drag || drag.day !== d) return;
                    const m = slotAt(e);
                    const from = Math.min(drag.anchor, m);
                    const to = Math.max(drag.anchor, m) + scale;
                    if (from !== drag.from || to !== drag.to) setDrag({ ...drag, from, to });
                  }}
                  onPointerUp={() => {
                    if (!drag || drag.day !== d) return;
                    setDrag(null);
                    // Glisser sur plusieurs cases : le rendez-vous s'ouvre dès le relâchement.
                    if (drag.to - drag.from > scale) {
                      setPicked(null);
                      createRange(d, drag.from, drag.to);
                      return;
                    }
                    // Simple clic : la case est choisie, sauf si elle l'est déjà (premier temps d'un double-clic).
                    if (!drag.keep) setPicked({ day: d, from: drag.from, to: drag.to });
                  }}
                  onPointerCancel={() => setDrag(null)}
                >
                  {Array.from({ length: ((DAY_TO - DAY_FROM) * 60) / scale }, (_, i) => (
                    <div
                      key={i}
                      className={(i * scale) % 60 === 0 ? "cal-slot" : "cal-slot sub"}
                      style={{ top: (i * scale * HOUR_PX) / 60, height: (scale * HOUR_PX) / 60 }}
                    />
                  ))}
                  {sameDay(d, now) && minuteOfDay(now, d) >= DAY_FROM * 60 && minuteOfDay(now, d) <= DAY_TO * 60 && (
                    <div className="cal-now" style={{ top: ((minuteOfDay(now, d) - DAY_FROM * 60) / 60) * HOUR_PX }} />
                  )}
                  {before > 0 && (
                    <button type="button" className="cal-outside top" onClick={() => updatePrefs({ fullDay: true })} title={t("Afficher la journée entière")}>
                      {t("{n} avant {hour}", { n: before, hour: formatHour(DAY_FROM) })}
                    </button>
                  )}
                  {after > 0 && (
                    <button type="button" className="cal-outside bottom" onClick={() => updatePrefs({ fullDay: true })} title={t("Afficher la journée entière")}>
                      {t("{n} après {hour}", { n: after, hour: formatHour(DAY_TO) })}
                    </button>
                  )}
                  {(() => {
                    // Créneau en cours de sélection, sinon créneau choisi.
                    const shown =
                      drag && drag.day === d
                        ? drag
                        : picked && picked.day === d && picked.from !== undefined && picked.to !== undefined
                          ? { from: picked.from, to: picked.to }
                          : null;
                    return (
                      shown && (
                        <div
                          className={drag && drag.day === d ? "cal-selection" : "cal-selection picked"}
                          style={{ top: ((shown.from - DAY_FROM * 60) / 60) * HOUR_PX, height: ((shown.to - shown.from) / 60) * HOUR_PX }}
                          title={t("Entrée ou double-clic : nouveau rendez-vous sur ce créneau")}
                        >
                          {hourFmt.format(atMinute(d, shown.from))} – {hourFmt.format(atMinute(d, shown.to))}
                        </div>
                      )
                    );
                  })()}
                  {moving?.started && moving.kind === "timed" && moving.target !== null && sameDay(moving.target, d) && (() => {
                    // Place d'arrivée du rendez-vous déplacé, à sa durée.
                    const o = moving.o;
                    const startMin = minuteOfDay(moving.target, d);
                    const length = (o.end - o.start) / 60_000;
                    return (
                      <div
                        className="cal-event move-ghost"
                        aria-hidden
                        style={{
                          top: ((startMin - DAY_FROM * 60) / 60) * HOUR_PX,
                          height: Math.max(20, (length / 60) * HOUR_PX - 2),
                          left: 2,
                          right: 2,
                          ["--event-color" as string]: colorOf(o),
                        }}
                      >
                        <span className="cal-event-title">{o.event.summary || t("(sans titre)")}</span>
                        <span className="cal-event-meta">
                          {hourFmt.format(moving.target)} – {hourFmt.format(moving.target + (o.end - o.start))}
                        </span>
                      </div>
                    );
                  })()}
                  {items.map(({ o, col, cols }) => {
                    // Position d'après l'heure affichée, pas la durée depuis minuit :
                    // juste aussi les jours de changement d'heure (F15).
                    const startMin = Math.max(DAY_FROM * 60, minuteOfDay(o.start, d));
                    const endMin = Math.min(DAY_TO * 60, minuteOfDay(o.end, d));
                    const top = ((startMin - DAY_FROM * 60) / 60) * HOUR_PX;
                    const height = Math.max(20, ((endMin - startMin) / 60) * HOUR_PX - 2);
                    return (
                      <button
                        key={o.key}
                        type="button"
                        className={isMoving(o) ? "cal-event moving" : "cal-event"}
                        style={{
                          top,
                          height,
                          left: `calc(${(col / cols) * 100}% + 2px)`,
                          width: `calc(${100 / cols}% - 4px)`,
                          ["--event-color" as string]: colorOf(o),
                        }}
                        {...movable(o, "timed")}
                  {...menuTriggers((x, y) => setEventMenu({ o, x, y }))}
                        title={tipOf(o, `${hourFmt.format(o.start)} – ${hourFmt.format(o.end)} ${o.event.summary}`)}
                      >
                        <span className="cal-event-title">{o.event.summary || t("(sans titre)")}</span>
                        {height > 34 && (
                          <span className="cal-event-meta">
                            {hourFmt.format(o.start)} – {hourFmt.format(o.end)}
                            {o.event.location ? ` · ${o.event.location}` : ""}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- vue mois

  const monthView = () => {
    const month = new Date(cursor).getMonth();
    const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
    return (
      <div className={general.weekNumbers ? "cal-month with-weeks" : "cal-month"}>
        <div className="cal-month-head">
          {general.weekNumbers && <span className="cal-weekno-head" />}
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="cal-month-grid">
          {days.map((d, i) => {
            const dayEnd = addDays(d, 1);
            const weekCell =
              general.weekNumbers && i % 7 === 0 ? (
                <button key={`w${d}`} type="button" className="cal-weekno" onClick={() => openWeek(d)} title={t("Voir la semaine")}>
                  {weekNo(d)}
                </button>
              ) : null;
            const items = visible.filter((o) => o.start < dayEnd && o.end > d).sort((a, b) => Number(isAllDay(b)) - Number(isAllDay(a)) || a.start - b.start);
            const outside = new Date(d).getMonth() !== month;
            return [
              weekCell,
              <div
                key={d}
                data-day={d}
                className={[
                  "cal-cell",
                  outside && "outside",
                  sameDay(d, now) && "today",
                  picked?.day === d && picked.from === undefined && "picked",
                  moving?.started && moving.kind === "month" && moving.target !== null && sameDay(moving.target, d) && "drop-target",
                ]
                  .filter(Boolean)
                  .join(" ")}
                // Case de la grille du mois : un clic choisit le jour ; Entrée ou un
                // double-clic y crée un rendez-vous. Elle prend le focus au clic, et
                // répond alors elle-même au clavier (Espace choisit, Entrée crée).
                role="gridcell"
                tabIndex={-1}
                aria-selected={picked?.day === d && picked.from === undefined}
                aria-label={dayRange.format(d)}
                onClick={(e) => e.target === e.currentTarget && setPicked({ day: d })}
                onDoubleClick={(e) => e.target === e.currentTarget && createPicked({ day: d })}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || e.ctrlKey || e.altKey || e.metaKey) return;
                  if (e.key === " ") {
                    e.preventDefault();
                    setPicked({ day: d });
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    // La touche ne remonte pas à la fenêtre, qui créerait un second rendez-vous.
                    e.nativeEvent.stopImmediatePropagation();
                    createPicked({ day: d });
                  }
                }}
              >
                <button type="button" className="cal-cell-num" onClick={() => openWeek(d)} title={t("Voir la semaine")}>
                  {new Date(d).getDate()}
                </button>
                {items.slice(0, 3).map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    className={[isAllDay(o) ? "cal-chip allday" : "cal-chip", isMoving(o) && "moving"].filter(Boolean).join(" ")}
                    style={{ ["--event-color" as string]: colorOf(o) }}
                    {...movable(o, "month", d)}
                  {...menuTriggers((x, y) => setEventMenu({ o, x, y }))}
                    title={tipOf(o, o.event.summary)}
                  >
                    {!isAllDay(o) && <span className="cal-chip-time">{hourFmt.format(o.start)}</span>}
                    {o.event.summary || t("(sans titre)")}
                  </button>
                ))}
                {items.length > 3 && (
                  <button type="button" className="cal-more" onClick={() => openWeek(d)}>
                    {t("{n} de plus", { n: items.length - 3 })}
                  </button>
                )}
              </div>,
            ];
          })}
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- vue année

  const yearView = () => {
    const year = new Date(cursor).getFullYear();
    // Jours occupés : couleur du premier rendez-vous du jour.
    const busy = new Map<string, string>();
    for (const o of visible) {
      for (let d = startOfDay(Math.max(o.start, from)); d < Math.min(o.end, to); d = addDays(d, 1)) {
        const key = new Date(d).toDateString();
        if (!busy.has(key)) busy.set(key, colorOf(o));
        if (o.end - o.start <= 0) break;
      }
    }
    return (
      <div className="cal-year">
        {Array.from({ length: 12 }, (_, m) => {
          const first = new Date(year, m, 1).getTime();
          const start = weekStart(first, firstDay);
          const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
          return (
            <div key={m} className="cal-mini">
              <button type="button" className="cal-mini-title" onClick={() => { setCursor(first); updatePrefs({ mode: "month" }); }}>
                {monthName.format(first)}
              </button>
              <div className={general.weekNumbers ? "cal-mini-grid with-weeks" : "cal-mini-grid"}>
                {general.weekNumbers && <span className="cal-mini-wd" />}
                {WEEKDAYS.map((w) => (
                  <span key={w} className="cal-mini-wd">{w.charAt(0).toUpperCase()}</span>
                ))}
                {cells.map((d, i) => {
                  const inMonth = new Date(d).getMonth() === m;
                  // Numéro de semaine en début de ligne, pour les lignes qui ont des jours du mois.
                  const rowHasMonth = i % 7 === 0 && [0, 6].some((k) => new Date(addDays(d, k)).getMonth() === m);
                  const weekCell =
                    general.weekNumbers && i % 7 === 0 ? (
                      <button
                        key={`w${d}`}
                        type="button"
                        className={rowHasMonth ? "cal-mini-weekno" : "cal-mini-weekno outside"}
                        onClick={() => rowHasMonth && openWeek(inMonth ? d : addDays(d, 6))}
                        title={t("Voir la semaine")}
                        tabIndex={rowHasMonth ? 0 : -1}
                      >
                        {weekNo(d)}
                      </button>
                    ) : null;
                  const color = inMonth ? busy.get(new Date(d).toDateString()) : undefined;
                  return [
                    weekCell,
                    <button
                      key={d}
                      type="button"
                      className={["cal-mini-day", !inMonth && "outside", sameDay(d, now) && "today", color && "busy"].filter(Boolean).join(" ")}
                      style={color ? { ["--event-color" as string]: color } : undefined}
                      onClick={() => inMonth && openWeek(d)}
                      tabIndex={inMonth ? 0 : -1}
                    >
                      {new Date(d).getDate()}
                    </button>,
                  ];
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="pim-view calendar-view">
      {sidebar}
      <div className="cal-main">
        <div className="cal-toolbar">
          <Button
            onClick={() => {
              setCursor(startOfDay(Date.now()));
              setMiniOffset(0);
            }}
          >
            {t("Aujourd'hui")}
          </Button>
          <Button appearance="subtle" icon={<Icon name="chevron-left" />} aria-label={t("Précédent")} onClick={() => move(-1)} />
          <Button appearance="subtle" icon={<Icon name="chevron-right" />} aria-label={t("Suivant")} onClick={() => move(1)} />
          {/* Titre sur une ligne, coupé proprement si la place manque (lot IF4) ; entier en infobulle. */}
          <h2 className="cal-title" title={title} aria-label={title}>
            <span className="cal-title-long">{title}</span>
            <span className="cal-title-short">{shortTitle}</span>
          </h2>
          <span className="status-spacer" />
          {mode === "week" && (
            // Plage horaire (lot AGD) : un seul bouton, qui porte le nom de la plage affichée ;
            // un clic passe à l'autre. Libellé abrégé dans une fenêtre étroite, comme le titre.
            <Button
              appearance="subtle"
              icon={<Icon name="event-time" />}
              className="cal-hours-range"
              onClick={() => updatePrefs({ fullDay: !prefs.fullDay })}
              title={prefs.fullDay ? t("Afficher de {from} à {to}", { from: formatHour(8), to: formatHour(20) }) : t("Afficher la journée entière")}
            >
              <span className="cal-range-long">{prefs.fullDay ? t("Journée entière") : t("Journée de travail")}</span>
              <span className="cal-range-short">{prefs.fullDay ? t("24 h") : t("Travail")}</span>
            </Button>
          )}
          <div className="fmt-segmented cal-modes" role="radiogroup" aria-label={t("Vue")}>
            {(
              [
                ["week", t("Semaine")],
                ["month", t("Mois")],
                ["year", t("Année")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                className={mode === value ? "on" : ""}
                onClick={() => updatePrefs({ mode: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <PimTransfer kind="calendar" collections={calendars} accounts={accounts} notify={notify} onImported={() => void reload()} />
          <Button appearance="subtle" icon={syncing ? <LibrixSpinner size={16} /> : <Icon name="sync" />} disabled={syncing} onClick={onSync} title={t("Synchroniser")}>
            {t("Synchroniser")}
          </Button>
        </div>
        {mode === "week" ? weekView() : mode === "month" ? monthView() : yearView()}
      </div>

      {editScope && (
        <Dialog open onOpenChange={(_, d) => !d.open && setEditScope(null)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Modifier un rendez-vous répété")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">
                  {t("« {title} » fait partie d'une série. Que faut-il modifier ?", { title: editScope.event.summary || t("(sans titre)") })}
                </p>
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button appearance="primary" onClick={() => editWithScope(editScope, "one")}>
                    {t("Cette occurrence")}
                  </Button>
                  <Button onClick={() => editWithScope(editScope, "series")}>{t("Toute la série")}</Button>
                  <Button onClick={() => setEditScope(null)}>{t("Annuler")}</Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {askScope && (
        <Dialog open onOpenChange={(_, d) => !d.open && setAskScope(null)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Déplacer un rendez-vous répété")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">
                  {t("« {title} » fait partie d'une série. Que faut-il déplacer ?", { title: askScope.o.event.summary || t("(sans titre)") })}
                </p>
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button
                    appearance="primary"
                    onClick={() => {
                      const { o, start } = askScope;
                      setAskScope(null);
                      void saveMove(o, start, "one");
                    }}
                  >
                    {t("Cette occurrence")}
                  </Button>
                  <Button
                    onClick={() => {
                      const { o, start } = askScope;
                      setAskScope(null);
                      void saveMove(o, start, "series");
                    }}
                  >
                    {t("Toute la série")}
                  </Button>
                  <Button onClick={() => setAskScope(null)}>{t("Annuler")}</Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {eventMenu && <ContextMenu x={eventMenu.x} y={eventMenu.y} items={eventMenuItems(eventMenu.o)} onClose={() => setEventMenu(null)} />}
      {dialog && dialog.occurrence && !editing ? (
        // Rendez-vous existant : sa fiche d'abord ; « Modifier » ouvre l'éditeur (lot H1b).
        <EventSheet
          draft={dialog}
          calendars={calendars}
          accounts={accounts}
          onClose={() => setDialog(null)}
          onEdit={() => (dialog.occurrence ? requestEdit(dialog.occurrence) : setEditing(true))}
          onSaved={async (message) => {
            setDialog(null);
            await reload();
            notify(message);
          }}
          onChanged={async (message) => {
            await reload();
            notify(message);
          }}
          onError={(title, e) => notify(title, String(e), "error")}
        />
      ) : dialog && (
        <EventDialog
          draft={dialog}
          calendars={calendars}
          accounts={accounts}
          onClose={() => setDialog(null)}
          onSaved={async (message) => {
            setDialog(null);
            await reload();
            notify(message);
          }}
          onError={(title, e) => notify(title, String(e), "error")}
        />
      )}
    </div>
  );
}
