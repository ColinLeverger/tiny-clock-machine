// node tests/clock.test.js — the pairing logic is the only thing that can
// silently lie about hours worked, so it gets the one check.
const assert = require("node:assert/strict");
const TCM = require("../js/clock.js");

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const punchTimes = (...args) => TCM.punch(...args).map(({k,t}) => ({k,t}));
const now = at(2026, 10, 1, 15, 0);           // Thu 1 Oct 2026, 15:00

const events = [
  { k: "in",  t: at(2026, 9, 29, 8, 30) },     // Tue: 8:30 -> 12:00, 12:45 -> 17:15 = 8h00, break 45m
  { k: "out", t: at(2026, 9, 29, 12, 0) },
  { k: "in",  t: at(2026, 9, 29, 12, 45) },
  { k: "out", t: at(2026, 9, 29, 17, 15) },
  { k: "in",  t: at(2026, 9, 30, 9, 0) },      // Wed: forgot to clock out -> stale, worth 0
  { k: "out", t: at(2026, 10, 1, 7, 0) },      // Thu: orphan out (no matching in), worth 0
  { k: "in",  t: at(2026, 10, 1, 13, 0) },     // Thu: open since 13:00, now 15:00 -> 2h00
  { k: "in",  t: at(2026, 9, 21, 9, 0) },      // previous week Mon: 9 -> 17 = 8h
  { k: "out", t: at(2026, 9, 21, 17, 0) },
];

const days = TCM.days(events, now);
assert.deepEqual(days.map(d => d.key), ["2026-10-01", "2026-09-30", "2026-09-29", "2026-09-21"]);

const [thu, wed, tue, mon] = days;
assert.equal(TCM.fmt(tue.ms), "8h00");
assert.equal(TCM.fmt(tue.breaks), "0h45");
assert.equal(wed.ms, 0); assert.ok(wed.stale);
assert.equal(TCM.fmt(thu.ms), "2h00"); assert.ok(thu.open); assert.ok(!thu.stale);
assert.ok(thu.sessions[0].orphan && thu.sessions[0].ms === 0);
assert.equal(mon.ms, 8 * 3600000);

const weeks = TCM.weeks(days);
assert.equal(weeks.length, 2);
assert.equal(weeks[0].start, at(2026, 9, 28, 0, 0));
assert.equal(TCM.fmt(weeks[0].ms), "10h00");
assert.equal(weeks[0].days.length, 3);

assert.ok(TCM.clockedIn(events, now));
assert.ok(!TCM.clockedIn(events, at(2026, 10, 2, 9, 0)), "yesterday's open in is not clocked-in today");
assert.equal(TCM.fmt(59 * 60000 + 29000), "0h59");
assert.equal(TCM.fmt(59 * 60000 + 31000), "1h00");

// punch(): first press of the day after 14:00 records a typical day ending now.
const late = at(2026, 10, 2, 16, 30);
assert.deepEqual(punchTimes([], late), [
  { k: "in", t: at(2026, 10, 2, 9, 0) }, { k: "out", t: at(2026, 10, 2, 12, 0) },
  { k: "in", t: at(2026, 10, 2, 14, 0) }, { k: "out", t: late },
]);
assert.deepEqual(punchTimes([], at(2026, 10, 2, 13, 59)), [{ k: "in", t: at(2026, 10, 2, 13, 59) }], "before 14:00 -> plain in");
assert.deepEqual(punchTimes(events, now), [{ k: "out", t: now }], "clocked in -> plain out");
assert.deepEqual(punchTimes([{ k: "in", t: at(2026, 10, 2, 8, 0) }, { k: "out", t: at(2026, 10, 2, 12, 0) }], late),
  [{ k: "in", t: late }], "already punched today -> plain in");
assert.equal(TCM.fmt(TCM.days(punchTimes([], late), late)[0].ms), "5h30");

// A day ends at the cap (18:30 by default, configurable): a late press clocks
// out at the cap, both for a plain out and for the typical-day fill. An in
// after the cap is kept as is.
const night = at(2026, 10, 2, 20, 40), cap = at(2026, 10, 2, 18, 30), seven = at(2026, 10, 2, 19, 0);
assert.equal(TCM.END, 18 * 60 + 30);
assert.deepEqual(punchTimes([{ k: "in", t: at(2026, 10, 2, 9, 0) }], night), [{ k: "out", t: cap }], "late out -> capped at 18:30");
assert.deepEqual(punchTimes([{ k: "in", t: at(2026, 10, 2, 9, 0) }], night, 19 * 60), [{ k: "out", t: seven }], "custom cap 19:00");
assert.deepEqual(punchTimes([{ k: "in", t: at(2026, 10, 2, 19, 30) }], night), [{ k: "out", t: night }], "in after the cap -> out now");
assert.deepEqual(punchTimes([], night).pop(), { k: "out", t: cap }, "late typical day ends at the cap");
assert.deepEqual(punchTimes([], night, 19 * 60).pop(), { k: "out", t: seven }, "late typical day, custom cap");
assert.deepEqual(punchTimes([{ k: "in", t: at(2026, 10, 2, 9, 0) }], cap - 60000), [{ k: "out", t: cap - 60000 }], "18:29 -> out now");

// delta(): worked days vs a daily target, today excluded while it runs.
const H = 3600000;
assert.deepEqual(TCM.delta(days, 7 * H, now), { ms: 2 * H, n: 2 }, "Tue + Mon at 8h vs 7h; Thu (today) and stale Wed skipped");
assert.deepEqual(TCM.delta(weeks[0].days, 7 * H, now), { ms: 1 * H, n: 1 });
assert.equal(TCM.sfmt(75 * 60000), "+1h15");
assert.equal(TCM.sfmt(-30 * 60000), "\u22120h30");
assert.equal(TCM.sfmt(20000), "0h00");

// Forgotten lunch: dropping out 12:00 / in 14:00 into a 09:00-17:30 day pairs
// into two sessions with a 2h break (what the history's scissors button does).
const split = TCM.days([
  { k: "in", t: at(2026, 10, 5, 9, 0) }, { k: "out", t: at(2026, 10, 5, 17, 30) },
  { k: "out", t: at(2026, 10, 5, TCM.LUNCH_OUT, 0) }, { k: "in", t: at(2026, 10, 5, TCM.LUNCH_IN, 0) },
], now)[0];
assert.equal(split.sessions.length, 2);
assert.equal(TCM.fmt(split.breaks), "2h00");
assert.equal(TCM.fmt(split.ms), "6h30");

// Day marks: a marked day exists without punches; "half" expects half the
// target even with no work, "off" expects nothing so any work is extra.
const marks = { "2026-09-22": "half", "2026-09-23": "off", "2026-09-24": "half", "2026-09-25": "off" };
const marked = TCM.days([
  { k: "in", t: at(2026, 9, 22, 9, 0) }, { k: "out", t: at(2026, 9, 22, 13, 0) },   // half day, worked 4h -> +0h30 vs 3h30
  { k: "in", t: at(2026, 9, 23, 9, 0) }, { k: "out", t: at(2026, 9, 23, 11, 0) },   // day off, worked 2h -> +2h00
], now, marks);                                                                      // 24th half, no work -> -3h30; 25th off, no work -> nothing
assert.deepEqual(marked.map(d => d.key), ["2026-09-25", "2026-09-24", "2026-09-23", "2026-09-22"]);
assert.equal(marked[1].mark, "half"); assert.equal(marked[1].ms, 0); assert.equal(marked[1].sessions.length, 0);
assert.deepEqual(TCM.delta(marked, 7 * H, now), { ms: (0.5 + 2 - 3.5) * H, n: 3 });
assert.equal(TCM.days(events, now).length, 4, "no marks -> unchanged");

// Full calendar periods include empty weeks, while recorded-week averages do not.
const reviewNow = at(2026, 10, 30, 15, 0);
const samples = [
  {k:"in", t:at(2026,10,5,9,0), source:"recorded"},
  {k:"out",t:at(2026,10,5,12,0), source:"recorded"},
  {k:"in", t:at(2026,10,5,13,0), source:"recorded"},
  {k:"out",t:at(2026,10,5,17,0), source:"recorded"},
  {k:"in", t:at(2026,10,19,10,0), source:"recorded"},
  {k:"out",t:at(2026,10,19,14,0), source:"recorded"}
];
const report = TCM.statistics(TCM.days(samples, reviewNow), reviewNow, 4);
assert.equal(report.total, 11 * H);
assert.equal(report.calendarAverage, 11 * H / 4);
assert.equal(report.recordedAverage, 11 * H / 2);
assert.equal(report.recordedWeeks, 2);
assert.equal(report.hasPrevious, false);
const previousSample = TCM.days([{k:"in",t:at(2026,9,7,9,0)},{k:"out",t:at(2026,9,7,11,0)}],reviewNow);
const withPrevious = TCM.statistics(TCM.days(samples,reviewNow).concat(previousSample),reviewNow,4);
assert.equal(withPrevious.hasPrevious,true);
assert.equal(withPrevious.previous,2*H);
assert.equal(withPrevious.difference,9*H);
assert.equal(report.difference, 11*H);
assert.equal(report.patternDays, 2);
assert.equal(report.typicalStart, 9 * 60 + 30);
assert.equal(report.typicalFinish, 15 * 60 + 30);
assert.equal(report.typicalBreak, H / 2);
assert.equal(TCM.statistics([], reviewNow, 4).recordedAverage, null);
assert.equal(TCM.statistics([], reviewNow, 4).typicalStart, null);
// A very old worked week cannot leak into the current four-week average.
assert.equal(TCM.statistics([mon], reviewNow, 4).recordedWeeks, 0);
assert.equal(TCM.punch([],at(2026,10,29,9,0))[0].source, "recorded");
const filled = TCM.punch([], at(2026,10,29,20,0));
assert.equal(filled[0].source, "typical");
assert.equal(filled.at(-1).source, "capped");
let filledDays = TCM.days(filled, reviewNow);
assert.deepEqual(TCM.reasons(filledDays[0]), ["Typical-day estimate", "Capped clock-out"]);
assert.equal(TCM.statistics(filledDays, at(2026,11,2,9,0), 4).patternDays, 0);
filled.forEach(e => e.reviewed = true);
assert.equal(filled[0].source, "typical", "confirmation preserves origin");
assert.deepEqual(TCM.reasons(TCM.days(filled, reviewNow)[0]), []);
assert.ok(TCM.reasons(wed).includes("Missing clock-out"));
assert.ok(TCM.reasons(thu).includes("Missing clock-in"));
// Clearing provenance flags cannot conceal a genuinely missing end.
assert.ok(TCM.reasons(TCM.days([{k:"in",t:at(2026,10,29,9,0),source:"reviewed"}],reviewNow)[0]).includes("Missing clock-out"));
const schedule = {"2026-10-26":"off", "2026-10-27":"half", "2026-10-31":"half"};
assert.equal(TCM.expected(at(2026,10,26,0,0), at(2026,11,2,0,0), 8*H, schedule), 28*H);
// Compare through Friday 15:00; last Friday's later clock-out must be clipped.
const compareEvents = [
  {k:"in",t:at(2026,10,23,9,0)}, {k:"out",t:at(2026,10,23,17,0)},
  {k:"in",t:at(2026,10,30,10,0)}
];
const weekReport = TCM.weeklyReview(compareEvents, reviewNow, 8*H, schedule);
assert.equal(weekReport.total, 5*H);
assert.equal(weekReport.previous, 6*H);
assert.equal(weekReport.difference, -H);
assert.equal(weekReport.target, 28*H);
assert.equal(weekReport.remaining, 23*H);
// Local calendar windows stay at midnight across the October DST change.
assert.equal(new Date(TCM.shiftDays(at(2026,10,26,0,0),-7)).getHours(), 0);
assert.equal(TCM.dayKey(TCM.shiftDays(at(2026,10,26,0,0),-7)), "2026-10-19");
assert.equal(new Date(TCM.shiftDays(reviewNow,-7)).getHours(), 15);
// The month view: every week touching the month, straddling weeks included.
assert.deepEqual(TCM.monthWeeks(at(2026,12,28,9,0)).map(TCM.dayKey), ["2026-11-30","2026-12-07","2026-12-14","2026-12-21","2026-12-28"]);
assert.equal(TCM.dayKey(TCM.monthWeeks(at(2027,1,15,9,0))[0]), "2026-12-28");
assert.equal(TCM.dayKey(TCM.monthStart(at(2026,12,31,9,0), 1)), "2027-01-01");
// A week off takes weekdays only, and never a worked or already marked day.
const offWeek = at(2026,10,26,0,0);
assert.deepEqual(TCM.freeDays(offWeek, []), ["2026-10-26","2026-10-27","2026-10-28","2026-10-29","2026-10-30"]);
const partly = TCM.days([{k:"in",t:at(2026,10,26,9,0)},{k:"out",t:at(2026,10,26,17,0)}], reviewNow, {"2026-10-27":"half"});
assert.deepEqual(TCM.freeDays(offWeek, partly), ["2026-10-28","2026-10-29","2026-10-30"]);
// Leave count: half days are 0.5, a marked weekend is not leave.
assert.equal(TCM.daysOff(schedule, offWeek, TCM.shiftDays(offWeek, 7)), 1.5);
assert.equal(TCM.daysOff(schedule, TCM.shiftDays(offWeek, 1), TCM.shiftDays(offWeek, 7)), 0.5);
// Public holidays are days off by default, can be worked, and are not leave.
// tests/holidays.json is the official list, calendrier.api.gouv.fr.
const official = require("./holidays.json");
const computed = Object.assign({}, ...[2027,2028,2029,2030,2031].map(TCM.holidaysOf));
assert.deepEqual(computed, official);
assert.equal(TCM.holiday("2035-03-26"), "Lundi de Pâques");
assert.equal(TCM.holiday("2026-12-25"), undefined, "history before 2027 is left alone");
assert.equal(TCM.effectiveMarks({}, 2027)["2027-05-06"], "off");
assert.equal(TCM.effectiveMarks({"2027-05-06":"work"}, 2027)["2027-05-06"], undefined);
assert.equal(TCM.effectiveMarks({"2027-05-06":"half"}, 2027)["2027-05-06"], "half");
assert.deepEqual(TCM.leaveMarks({"2027-05-06":"off","2027-05-07":"off","2027-05-17":"work"}), {"2027-05-07":"off"});
assert.equal(TCM.ownMark("2027-05-06", ""), "work");
assert.equal(TCM.ownMark("2027-05-06", "off"), undefined);
assert.equal(TCM.ownMark("2027-05-07", ""), undefined);
assert.equal(TCM.expected(at(2027,5,3,0,0), at(2027,5,10,0,0), 8*H, TCM.effectiveMarks({}, 2027)), 32*H);
// Automations: "in" and "out" record a real change only, never a typical day.
const auto = at(2026,10,30,15,0), inside = [{k:"in",t:at(2026,10,30,9,0)}];
assert.deepEqual(TCM.punch([], auto, undefined, "in"), [{k:"in",t:auto,source:"recorded"}]);
assert.deepEqual(TCM.punch(inside, auto, undefined, "in"), []);
assert.deepEqual(TCM.punch([], auto, undefined, "out"), []);
assert.deepEqual(TCM.punch(inside, auto, undefined, "out"), [{k:"out",t:auto,source:"recorded"}]);
assert.deepEqual(TCM.punch([{k:"in",t:at(2026,10,29,9,0)}], auto, undefined, "out"), [], "yesterday's open session is left for review");
// Leave: an even share per month, rounded down to the half day.
assert.deepEqual([0,1,2,5,6,11].map(m => TCM.earned([0, 25], m)), [2, 4, 6, 12, 14.5, 25]);
assert.equal(TCM.earned([3, 3], 6), 3);
console.log("clock tests passed");
