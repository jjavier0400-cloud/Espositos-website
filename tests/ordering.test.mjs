// Run with:  node --test tests/ordering.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ordering as s } from "../src/data/ordering.ts";
import { hours } from "../src/data/site.ts";
import { priceOrder, beforeCutoff, pickupDays, checkPickup, checkOrder, pickupAvailable, toMinutes } from "../src/lib/ordering.ts";

const week = hours.week;
const at = (date, time) => ({ date, minutes: toMinutes(time) });
const MON = "2026-11-30", TUE = "2026-12-01", SAT = "2026-12-05", SUN = "2026-12-06";
const customer = s.sampleCustomer;

test("prices: every product adds up exactly", () => {
  const r = priceOrder({ bag40: 1, sleeve: 1, bag16: 1, bag5: 1, pellets: 10, blocks: 10 }, s);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lines.map((l) => l.cents), [1000, 1200, 500, 250, 1500, 1400]);
  assert.equal(r.totalCents, 5850);
  assert.equal(r.totalLb, 121);
});

test("dry ice: 9 and 101 lb rejected, 10 and 100 lb accepted", () => {
  for (const id of ["pellets", "blocks"]) {
    for (const lb of [9, 101]) assert.equal(priceOrder({ [id]: lb }, s).errors.length, 1, `${id} ${lb}`);
    for (const lb of [10, 100]) assert.deepEqual(priceOrder({ [id]: lb }, s).errors, [], `${id} ${lb}`);
  }
});

test("dry ice: pellets and blocks count together", () => {
  assert.deepEqual(priceOrder({ pellets: 5, blocks: 5 }, s).errors, []);
  assert.equal(priceOrder({ pellets: 60, blocks: 41 }, s).errors.length, 1);
});

test("amounts: empty, negative, partial and invalid numbers are rejected", () => {
  assert.equal(priceOrder({}, s).errors.length, 1);
  for (const n of [-1, 1.5, NaN, Infinity]) assert.ok(priceOrder({ bag5: n }, s).errors.length, String(n));
  assert.ok(priceOrder({ pellets: 10.5 }, s).errors.length);
});

test("cutoff and close: checked on weekdays, Saturday and Sunday", () => {
  for (const [date, cutoff, after, close, afterClose] of [
    [MON, "14:30", "14:31", "15:00", "15:01"],
    [SAT, "14:30", "14:31", "15:00", "15:01"],
    [SUN, "12:30", "12:31", "13:00", "13:01"],
  ]) {
    assert.equal(beforeCutoff(at(date, cutoff), week, s), true, `${date} ${cutoff}`);
    for (const t of [after, close, afterClose]) {
      assert.equal(beforeCutoff(at(date, t), week, s), false, `${date} ${t}`);
      const days = pickupDays(at(date, t), 0, week, s);
      assert.equal(days.length, 1);
      assert.equal(days[0].location, "store");
    }
  }
});

test("before opening and up to the cutoff: same-day or future cooler pickup after closing", () => {
  for (const t of ["00:00", "07:00", "14:30"]) {
    const days = pickupDays(at(MON, t), 0, week, s);
    assert.ok(days.every((d) => d.location === "cooler"));
    assert.equal(days[0].date, MON);
    assert.equal(days[0].times[0], toMinutes("15:00"));
    assert.ok(days.length > 1);
  }
});

test("store pickup: next day, during that day's hours", () => {
  const [d] = pickupDays(at(SAT, "15:01"), 0, week, s);
  assert.equal(d.date, SUN);
  assert.equal(d.times[0], toMinutes("09:30"));
  assert.ok(d.times.at(-1) < toMinutes("13:00"));
});

test("closed dates: skipped for both pickup types", () => {
  const closed = { ...s, pickup: { ...s.pickup, closedDates: [TUE] } };
  assert.equal(pickupDays(at(MON, "16:00"), 0, week, closed)[0].date, "2026-12-02");
  assert.ok(pickupDays(at(MON, "10:00"), 0, week, closed).every((d) => d.date !== TUE));
});

test("dry ice never goes in the cooler, even in a mixed order or a forced choice", () => {
  for (const t of ["10:00", "16:00"]) {
    const days = pickupDays(at(MON, t), 10, week, s);
    assert.deepEqual(days.map((d) => [d.location, d.date]), [["store", TUE]]);
  }
  const forced = { location: "cooler", date: MON, time: toMinutes("15:00") };
  assert.equal(checkPickup({ bag5: 1, pellets: 10 }, forced, at(MON, "10:00"), week, s).length, 1);
});

test("cooler cap: 300 lb allowed, more rejected, including earlier orders", () => {
  const pickup = { location: "cooler", date: MON, time: toMinutes("15:00") };
  const now = at(MON, "10:00");
  const lb300 = { bag40: 7, bag5: 4 };
  assert.equal(priceOrder(lb300, s).totalLb, 300);
  assert.deepEqual(checkPickup(lb300, pickup, now, week, s), []);
  assert.equal(checkPickup({ ...lb300, bag5: 5 }, pickup, now, week, s).length, 1);
  assert.deepEqual(checkPickup({ bag5: 1 }, pickup, now, week, s, 295), []);
  assert.equal(checkPickup({ bag5: 1 }, pickup, now, week, s, 296).length, 1);
});

test("setting: future cooler booking after close can be turned on", () => {
  const on = { ...s, pickup: { ...s.pickup, afterCloseAllowsFutureCooler: true } };
  const days = pickupDays(at(MON, "16:00"), 0, week, on);
  assert.ok(days.some((d) => d.location === "cooler"));
  assert.ok(days.every((d) => d.date !== MON));
  assert.ok(pickupDays(at(MON, "16:00"), 10, week, on).every((d) => d.location === "store"));
});

test("unchecked box blocks cooler payment; store pickup doesn't need it", () => {
  const cooler = { cart: { bag5: 1 }, customer, accepted: false, pickup: { location: "cooler", date: MON, time: toMinutes("15:00") } };
  assert.equal(checkOrder(cooler, at(MON, "10:00"), week, s).length, 1);
  assert.deepEqual(checkOrder({ ...cooler, accepted: true }, at(MON, "10:00"), week, s), []);
  const store = { ...cooler, pickup: { location: "store", date: TUE, time: toMinutes("08:00") } };
  assert.deepEqual(checkOrder(store, at(MON, "16:00"), week, s), []);
});

test("a cooler choice made before the cutoff is rejected after it", () => {
  const pickup = { location: "cooler", date: MON, time: toMinutes("15:00") };
  const order = { cart: { bag5: 1 }, customer, accepted: true, pickup };
  assert.deepEqual(checkOrder(order, at(MON, "14:30"), week, s), []);
  assert.ok(checkOrder(order, at(MON, "14:31"), week, s).length);
});

test("name, phone and email are all required", () => {
  const order = { cart: { bag5: 1 }, accepted: true, pickup: { location: "cooler", date: MON, time: toMinutes("15:00") }, customer: { name: " ", phone: "123", email: "nope" } };
  assert.equal(checkOrder(order, at(MON, "10:00"), week, s).length, 3);
});

test("an order over the cooler cap explains the cap, not an expired pickup time", () => {
  const pickup = { location: "cooler", date: MON, time: toMinutes("15:00") };
  const now = at(MON, "10:00");
  assert.equal(pickupAvailable({ bag40: 8 }, pickup, now, week, s), true);
  assert.match(checkPickup({ bag40: 8 }, pickup, now, week, s)[0], /300 lb/);
});
