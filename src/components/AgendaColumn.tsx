// Colonne Agenda à droite des messages (lot AG) : un petit mois avec les
// numéros de semaine (clic : cette semaine dans la colonne), les rendez-vous
// de la semaine jour par jour (tous, par défaut), puis les tâches en cours
// juste après, sous une séparation qui se déplace à la souris ou au clavier. Un clic sur un jour ou un rendez-vous
// ouvre l'agenda sur ce jour.
import { Button } from "@fluentui/react-components";
import { ChevronLeft16Regular, ChevronRight16Regular, Dismiss16Regular } from "@fluentui/react-icons";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { api } from "../api";
import { agendaWeek, clampWeekHeight, loadWeekMax, saveWeekMax } from "../agenda";
import { addDays, busyDays as busyDaysIn, occurrences, weekNumber, weekStart, type Occurrence } from "../calendar";
import { calendarColor, defaultColors, loadCalendarPrefs } from "../calendar-prefs";
import { formatTime, useGeneral } from "../general";
import { locale, t } from "../i18n";
import { allDeclined } from "../invites";
import { holdsEvents } from "../tasks";
import type { Account, CalEvent, PimCollection } from "../types";
import { MiniMonths } from "./MiniMonths";
import { TasksPanel } from "./TasksPanel";

interface Props {
  accounts: Account[];
  /** Change quand les agendas ont été relus. */
  version: number;
  notify: (title: string, body?: string, intent?: "success" | "error" | "info") => void;
  /** Ouvre l'agenda sur ce jour (minuit local). */
  onOpenDay: (day: number) => void;
  onClose: () => void;
}

const DAY_MS = 86_400_000;
const dayTitle = new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" });
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const firstOfMonth = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const addMonths = (t: number, n: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
};
/** Noms courts des jours (index 0 = dimanche) ; le 1er janvier 2023 est un dimanche. */
const WEEKDAY_NAMES = (() => {
  const f = new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2023, 0, 1 + i))));
})();

export function AgendaColumn({ accounts, version, notify, onOpenDay, onClose }: Props) {
  const general = useGeneral();
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [calendars, setCalendars] = useState<PimCollection[]>([]);
  /** Semaines d'écart avec la semaine en cours. */
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  // Agendas masqués et couleurs de la vue Agenda, relus avec les agendas.
  const [prefs, setPrefs] = useState(loadCalendarPrefs);
  // Séparation : par défaut, tous les rendez-vous et les tâches juste après.
  // Déplacée, elle fixe la hauteur de la semaine (qui défile si elle est trop
  // petite) ; hauteur gardée, double-clic : retour au réglage par défaut.
  const weekBox = useRef<HTMLDivElement>(null);
  const tasksBox = useRef<HTMLDivElement>(null);
  const [weekMax, setWeekMax] = useState(loadWeekMax);
  const keepWeekMax = (height: number | null) => {
    setWeekMax(height);
    saveWeekMax(height);
  };
  const resizeTo = (height: number) => {
    const week = weekBox.current;
    // Place partagée : la semaine et les tâches, sous l'en-tête et le petit mois.
    const space = (week?.clientHeight ?? 0) + (tasksBox.current?.clientHeight ?? 0);
    keepWeekMax(clampWeekHeight(height, space));
  };
  const startResize = (e: MouseEvent) => {
    e.preventDefault();
    const origin = e.clientY;
    const start = weekBox.current?.clientHeight ?? 0;
    // Vers le bas : la semaine grandit, les tâches rétrécissent.
    const move = (ev: globalThis.MouseEvent) => resizeTo(start + ev.clientY - origin);
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      document.body.classList.remove("resizing", "resizing-rows");
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    document.body.classList.add("resizing", "resizing-rows");
  };
  const resizeByKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16;
    const current = weekBox.current?.clientHeight ?? 0;
    if (e.key === "ArrowUp") resizeTo(current - step);
    else if (e.key === "ArrowDown") resizeTo(current + step);
    else return;
    e.preventDefault();
  };

  useEffect(() => {
    let alive = true;
    Promise.all([api.events(), api.pimCollections()])
      .then(([list, collections]) => {
        if (!alive) return;
        const emails = accounts.map((a) => a.email);
        const known = new Set(["local", ...accounts.map((a) => a.id)]);
        setEvents(list.filter((e) => !allDeclined(e, emails)));
        setCalendars(collections.filter((c) => holdsEvents(c) && known.has(c.account)));
        setPrefs(loadCalendarPrefs());
      })
      .catch((e) => notify(t("Agenda illisible"), String(e), "error"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, accounts]);

  // Changement de jour (application jamais fermée) : « aujourd'hui » suit.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const thisWeek = weekStart(now, general.weekStart);
  const start = addDays(thisWeek, 7 * offset);
  /**
   * Petit mois : celui de la semaine affichée (son jeudi, comme pour les
   * numéros de semaine), décalable par ses flèches ; il suit la semaine.
   */
  const [monthShift, setMonthShift] = useState(0);
  useEffect(() => setMonthShift(0), [offset]);
  const month = addMonths(firstOfMonth(addDays(start, 3)), monthShift);
  const showWeekOf = (day: number) => setOffset(Math.round((weekStart(day, general.weekStart) - thisWeek) / (7 * DAY_MS)));
  const today = startOfDay(now);
  const shownCalendars = useMemo(() => {
    const hidden = new Set(prefs.hidden);
    return new Set(calendars.filter((c) => !hidden.has(c.url)).map((c) => c.url));
  }, [calendars, prefs.hidden]);
  const week = useMemo(
    () => agendaWeek(events.filter((e) => shownCalendars.has(e.calendar)), start),
    [events, shownCalendars, start],
  );
  const busyDays = useMemo(() => {
    const from = weekStart(month, general.weekStart);
    const to = addDays(weekStart(addMonths(month, 1), general.weekStart), 7);
    return busyDaysIn(occurrences(events.filter((e) => shownCalendars.has(e.calendar)), from, to), from, to);
  }, [events, shownCalendars, month, general.weekStart]);
  const defaults = useMemo(() => defaultColors(calendars, accounts, prefs.colors), [calendars, accounts, prefs.colors]);
  const colorOf = (o: Occurrence) => calendarColor(o.event.calendar, o.event.source, prefs.colors, defaults, accounts);

  /** « Journée », « 09:00 – 10:30 », ou « depuis … » / « jusqu'à … » sur plusieurs jours. */
  const when = (o: Occurrence, day: number) => {
    const end = day + DAY_MS;
    if (o.allDay || (o.start <= day && o.end >= end)) return t("Journée");
    if (o.start < day) return t("jusqu'à {time}", { time: formatTime(o.end) });
    if (o.end > end) return t("dès {time}", { time: formatTime(o.start) });
    return o.end > o.start ? `${formatTime(o.start)} – ${formatTime(o.end)}` : formatTime(o.start);
  };

  const range = `${dayTitle.format(start)} – ${dayTitle.format(addDays(start, 6))}`;

  return (
    <aside
      className={weekMax === null ? "pane agenda-column" : "pane agenda-column sized"}
      aria-label={t("Agenda de la semaine")}
    >
      <div className="agenda-column-head">
        <Button
          size="small"
          appearance="subtle"
          icon={<ChevronLeft16Regular />}
          aria-label={t("Semaine précédente")}
          title={t("Semaine précédente")}
          onClick={() => setOffset((n) => n - 1)}
        />
        <button
          type="button"
          className="agenda-column-title"
          title={t("Revenir à cette semaine")}
          onClick={() => setOffset(0)}
          disabled={offset === 0}
        >
          {offset === 0 ? t("Cette semaine") : range}
        </button>
        <Button
          size="small"
          appearance="subtle"
          icon={<ChevronRight16Regular />}
          aria-label={t("Semaine suivante")}
          title={t("Semaine suivante")}
          onClick={() => setOffset((n) => n + 1)}
        />
        <Button
          size="small"
          appearance="subtle"
          icon={<Dismiss16Regular />}
          aria-label={t("Masquer l'agenda")}
          title={t("Masquer l'agenda")}
          onClick={onClose}
        />
      </div>
      <div className="agenda-column-month">
        <MiniMonths
          months={[month]}
          firstDay={general.weekStart}
          weekdays={Array.from({ length: 7 }, (_, i) => WEEKDAY_NAMES[(general.weekStart + i) % 7])}
          weekNo={(day) => weekNumber(day, general.weekStart, general.firstWeek)}
          now={now}
          shown={[start, addDays(start, 7)]}
          busy={busyDays}
          onPrevious={() => setMonthShift((n) => n - 1)}
          onNext={() => setMonthShift((n) => n + 1)}
          onPick={showWeekOf}
        />
      </div>
      <div ref={weekBox} className="agenda-column-week" style={weekMax === null ? undefined : { height: weekMax }}>
        {week.map(({ day, items }) => (
          <section
            key={day}
            className={day === today ? "agenda-day today" : day < today ? "agenda-day past" : "agenda-day"}
            aria-label={dayTitle.format(day)}
          >
            <button type="button" className="agenda-day-title" onClick={() => onOpenDay(day)} title={t("Ouvrir l'agenda ce jour")}>
              {dayTitle.format(day)}
            </button>
            {items.length === 0 ? (
              <p className="muted agenda-empty">{t("Rien de prévu")}</p>
            ) : (
              <ul className="agenda-items">
                {items.map((o) => (
                  <li key={`${o.key}|${day}`}>
                    <button
                      type="button"
                      className={o.event.status === "CANCELLED" ? "agenda-item cancelled" : "agenda-item"}
                      style={{ borderLeftColor: colorOf(o) }}
                      onClick={() => onOpenDay(day)}
                      title={[o.event.summary, o.event.location].filter(Boolean).join(" — ")}
                    >
                      <span className="agenda-item-time">{when(o, day)}</span>
                      <span className="agenda-item-title">{o.event.summary || t("(sans titre)")}</span>
                      {o.event.location && <span className="muted agenda-item-place">{o.event.location}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {/* Bouton plutôt qu'un séparateur focalisable : il se règle aussi au
          clavier (flèches), et un élément non interactif ne prend pas le focus. */}
      <button
        type="button"
        className="splitter splitter-rows agenda-column-splitter"
        aria-label={t("Séparation entre la semaine et les tâches")}
        title={t("Glisser pour régler la hauteur (double-clic : par défaut)")}
        onMouseDown={startResize}
        onDoubleClick={() => keepWeekMax(null)}
        onKeyDown={resizeByKey}
      />
      <div ref={tasksBox} className="agenda-column-tasks">
        <TasksPanel accounts={accounts} version={version} notify={notify} />
      </div>
    </aside>
  );
}
