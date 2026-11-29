// Tâches (lot TA).
import { test } from "node:test";
import assert from "node:assert/strict";

const { dueInput, dueState, holdsEvents, holdsTasks, sortTasks, withDueInput } = await import("../../src/tasks.ts");

const task = (extra = {}) => ({
  id: "",
  source: "",
  calendar: "",
  uid: "",
  summary: "",
  description: "",
  due: { value: "", tzid: "" },
  completed: false,
  completedAt: "",
  priority: 0,
  recurring: false,
  ...extra,
});
const col = (components) => ({ account: "a", url: "u", kind: "calendar", name: "", color: "", components });

test("TA : agendas de tâches et de rendez-vous", () => {
  assert.ok(!holdsTasks(col("")) && holdsEvents(col("")), "types inconnus : rendez-vous seulement (mailo)");
  assert.ok(holdsTasks({ ...col(""), url: "local:calendar" }), "agenda de cet ordinateur");
  assert.ok(holdsTasks(col("VTODO")) && !holdsEvents(col("VTODO")));
  assert.ok(!holdsTasks(col("VEVENT")) && holdsEvents(col("VEVENT")));
  assert.ok(!holdsTasks({ ...col(""), kind: "contacts" }));
});

test("TA : tri, échéances et champ de date", () => {
  const now = new Date(2026, 10, 28, 12).getTime();
  const late = task({ uid: "late", summary: "b", due: { value: "20261127", tzid: "" } });
  const today = task({ uid: "today", due: { value: "20261128T170000", tzid: "Europe/Paris" } });
  const none = task({ uid: "none", priority: 1 });
  const high = task({ uid: "high", summary: "a", due: { value: "20261127", tzid: "" }, priority: 1 });
  const done = task({ uid: "done", completed: true, completedAt: "20261120T100000Z" });
  const recent = task({ uid: "recent", completed: true, completedAt: "20261125T100000Z" });
  assert.deepEqual(sortTasks([done, none, today, late, recent, high]).map((t) => t.uid), ["high", "late", "today", "none", "recent", "done"]);
  assert.equal(dueState(late, now), "overdue");
  assert.equal(dueState(today, now), "today");
  assert.equal(dueState(none, now), "none");
  assert.equal(dueState({ ...late, completed: true }, now), "none", "terminée : plus en retard");
  assert.equal(dueInput(today), "2026-11-28");
  assert.deepEqual(withDueInput(today, "2026-11-28"), today.due, "même jour : heure gardée");
  assert.deepEqual(withDueInput(today, "2026-12-01"), { value: "20261201", tzid: "" });
  assert.deepEqual(withDueInput(today, ""), { value: "", tzid: "" });
});
