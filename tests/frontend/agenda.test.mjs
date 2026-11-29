// Colonne Agenda de la vue courrier (lot AG). Fuseau fixé à Europe/Paris par setup.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { agendaWeek, clampWeekHeight, loadAgendaShown, loadWeekMax, saveAgendaShown, saveWeekMax } = await import("../../src/agenda.ts");
const { calendarColor, defaultColors } = await import("../../src/calendar-prefs.ts");

const event = (uid, summary, start, end, extra = {}) => ({
  id: `cal|${uid}`,
  source: "local",
  calendar: "local:calendar",
  uid,
  summary,
  location: "",
  description: "",
  start: { value: start, tzid: start.length > 8 ? "Europe/Paris" : "" },
  end: { value: end, tzid: end.length > 8 ? "Europe/Paris" : "" },
  duration: "",
  allDay: start.length === 8,
  rrule: "",
  exdates: [],
  recurrenceId: "",
  organizer: "",
  ...extra,
});
const monday = new Date(2026, 10, 30).getTime();

test("AG : rendez-vous de la semaine, jour par jour", () => {
  const week = agendaWeek(
    [
      event("b", "Réunion", "20261130T090000", "20261130T100000"),
      event("a", "Café", "20261130T083000", "20261130T084500"),
      event("j", "Congés", "20261201", "20261203"),
      event("n", "Nuit", "20261202T230000", "20261203T010000"),
      event("z", "Rappel", "20261204T120000", "20261204T120000"),
      event("x", "Ailleurs", "20261210T090000", "20261210T100000"),
      event("w", "Hebdo", "20261124T140000", "20261124T150000", { rrule: "FREQ=WEEKLY" }),
    ],
    monday,
  );
  assert.equal(week.length, 7);
  assert.equal(week[0].day, monday);
  const names = week.map((d) => d.items.map((o) => o.event.summary));
  assert.deepEqual(names[0], ["Café", "Réunion"], "par heure de début");
  assert.deepEqual(names[1], ["Congés", "Hebdo"], "série développée, journée entière d'abord");
  assert.deepEqual(names[2], ["Congés", "Nuit"], "journée entière sur chacun de ses jours");
  assert.deepEqual(names[3], ["Nuit"], "rendez-vous qui passe minuit : aussi le lendemain");
  assert.deepEqual(names[4], ["Rappel"], "rendez-vous sans durée");
  assert.deepEqual(names.slice(5), [[], []], "hors de la semaine : rien");
});

test("AG : choix d'afficher la colonne gardé", () => {
  assert.equal(loadAgendaShown(), false, "masquée par défaut");
  saveAgendaShown(true);
  assert.equal(loadAgendaShown(), true);
  saveAgendaShown(false);
  assert.equal(loadAgendaShown(), false);
});

test("AG : couleurs des agendas partagées avec la vue Agenda", () => {
  const cal = (url, color, account = "a1") => ({ account, url, kind: "calendar", name: url, color, components: "" });
  const accounts = [{ id: "a1", color: "#123456" }];
  const calendars = [cal("u1", "#c62828"), cal("u2", "#c62828"), cal("u3", "")];
  const defaults = defaultColors(calendars, accounts, { u3: "#2e7d32" });
  assert.equal(defaults.u1, "#c62828", "couleur du serveur");
  assert.notEqual(defaults.u2, "#c62828", "même couleur qu'un autre agenda : une autre de la palette");
  assert.equal(defaults.u3, undefined, "couleur choisie : pas de couleur par défaut");
  assert.equal(calendarColor("u3", "a1", { u3: "#2e7d32" }, defaults, accounts), "#2e7d32");
  assert.equal(calendarColor("inconnu", "a1", {}, defaults, accounts), "#123456", "agenda inconnu : couleur du compte");
});

test("AG : séparation entre la semaine et les tâches, bornée et gardée", () => {
  assert.equal(clampWeekHeight(300, 800), 300);
  assert.equal(clampWeekHeight(20, 800), 120, "semaine jamais plus basse que 120 px");
  assert.equal(clampWeekHeight(790, 800), 720, "les tâches gardent 80 px");
  assert.equal(clampWeekHeight(300, 100), 120, "place trop petite : le minimum de la semaine");
  assert.equal(loadWeekMax(), null, "par défaut : tous les rendez-vous, les tâches juste après");
  saveWeekMax(320);
  assert.equal(loadWeekMax(), 320);
  saveWeekMax(null);
  assert.equal(loadWeekMax(), null, "double-clic : retour à tous les rendez-vous");
});
