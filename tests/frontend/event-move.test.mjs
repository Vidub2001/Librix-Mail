// Rendez-vous déplacé à la souris (lot AGD). Fuseau fixé à Europe/Paris par setup.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { occurrences } from "../../src/calendar.ts";
import { asksScope, movedEvent } from "../../src/event-move.ts";

const event = (fields) => ({
  id: "cal|1",
  source: "local",
  calendar: "local:calendar",
  uid: "u1",
  summary: "Réunion",
  location: "",
  description: "",
  start: { value: "", tzid: "" },
  end: { value: "", tzid: "" },
  duration: "",
  allDay: false,
  rrule: "",
  exdates: [],
  recurrenceId: "",
  organizer: "",
  ...fields,
});
const day = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const only = (e, from, to) => occurrences([e], from, to);

test("AGD : rendez-vous simple, nouvelle heure et nouveau jour, même durée", () => {
  const e = event({ start: { value: "20261210T090000", tzid: "Europe/Paris" }, end: { value: "20261210T103000", tzid: "Europe/Paris" } });
  const [o] = only(e, day(2026, 12, 7), day(2026, 12, 14));
  assert.equal(asksScope(o), false);
  const moved = movedEvent(o, day(2026, 12, 11, 14, 15), "one");
  assert.deepEqual(moved.start, { value: "20261211T141500", tzid: "Europe/Paris" });
  assert.deepEqual(moved.end, { value: "20261211T154500", tzid: "Europe/Paris" });
  assert.equal(moved.rrule, "");
  assert.equal(moved.recurrenceId, "");
});

test("AGD : journée entière déplacée en jours, durée en jours gardée", () => {
  const e = event({ allDay: true, start: { value: "20261210", tzid: "" }, end: { value: "20261212", tzid: "" } });
  const [o] = only(e, day(2026, 12, 7), day(2026, 12, 14));
  const moved = movedEvent(o, day(2026, 12, 8), "one");
  assert.deepEqual([moved.start.value, moved.end.value], ["20261208", "20261210"]);
});

test("AGD : occurrence seule d'une série, exception avec sa valeur d'origine", () => {
  const e = event({
    rrule: "FREQ=WEEKLY",
    start: { value: "20261203T090000", tzid: "Europe/Paris" },
    end: { value: "20261203T100000", tzid: "Europe/Paris" },
  });
  const o = only(e, day(2026, 12, 7), day(2026, 12, 14)).find((x) => new Date(x.start).getDate() === 10);
  assert.ok(o);
  assert.equal(asksScope(o), true);
  const moved = movedEvent(o, day(2026, 12, 11, 9), "one");
  assert.equal(moved.recurrenceId, o.occurrenceValue);
  assert.equal(moved.rrule, "");
  assert.deepEqual(moved.start, { value: "20261211T090000", tzid: "Europe/Paris" });
  assert.equal(moved.uid, "u1");
});

test("AGD : série entière décalée du même écart depuis son premier début", () => {
  const e = event({
    rrule: "FREQ=WEEKLY",
    start: { value: "20261203T090000", tzid: "Europe/Paris" },
    end: { value: "20261203T100000", tzid: "Europe/Paris" },
  });
  const o = only(e, day(2026, 12, 7), day(2026, 12, 14)).find((x) => new Date(x.start).getDate() === 10);
  const moved = movedEvent(o, day(2026, 12, 10, 11), "series");
  assert.deepEqual(moved.start, { value: "20261203T110000", tzid: "Europe/Paris" });
  assert.deepEqual(moved.end, { value: "20261203T120000", tzid: "Europe/Paris" });
  assert.equal(moved.rrule, "FREQ=WEEKLY");
  assert.equal(moved.recurrenceId, "");
});

test("AGD : rendez-vous enregistré en UTC, reste en UTC", () => {
  const e = event({ start: { value: "20261210T080000Z", tzid: "" }, end: { value: "20261210T090000Z", tzid: "" } });
  const [o] = only(e, day(2026, 12, 7), day(2026, 12, 14));
  const moved = movedEvent(o, day(2026, 12, 10, 10), "one");
  assert.deepEqual([moved.start.value, moved.end.value], ["20261210T090000Z", "20261210T100000Z"]);
});

test("AGD : occurrence modifiée dont le serveur a réécrit l'UID (Mailo : @ devenu _), l'origine disparaît", () => {
  const series = event({
    uid: "s1@vortexmail",
    rrule: "FREQ=WEEKLY;INTERVAL=1",
    start: { value: "20261110T140000", tzid: "Europe/Paris" },
    end: { value: "20261110T150000", tzid: "Europe/Paris" },
  });
  const moved = event({
    uid: "s1_vortexmail",
    recurrenceId: "20261208T140000",
    start: { value: "20261209T110000", tzid: "Europe/Paris" },
    end: { value: "20261209T120000", tzid: "Europe/Paris" },
  });
  const week = occurrences([series, moved], day(2026, 12, 7), day(2026, 12, 14));
  assert.deepEqual(
    week.map((o) => new Date(o.start).getDate()),
    [9],
    "le mardi 8 ne doit plus apparaître",
  );
  assert.equal(week[0].series?.uid, "s1@vortexmail");
});
