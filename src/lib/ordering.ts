// Ordering rules: prices, limits and pickup choices. No page code in here.
// Dates are "YYYY-MM-DD" and times are minutes after midnight, both in New Jersey time.
// In the demo these rules run in the browser. A real version must ALSO run them on the server.
import type { ordering } from "../data/ordering";

export type Settings = typeof ordering;
export type Day = { day: number; label: string; open: string | null; close: string | null };
export type Now = { date: string; minutes: number };
export type Cart = Record<string, number>; // product id -> quantity (or pounds for dry ice)
export type Location = "cooler" | "store";
export type PickupDay = { location: Location; date: string; times: number[] };
export type Pickup = { location: Location; date: string; time: number };
export type Customer = { name: string; phone: string; email: string };

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Opening and closing times for a date, or null when the store is closed. */
export function hoursOn(date: string, week: Day[], s: Settings) {
  if (s.pickup.closedDates.includes(date)) return null;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const day = week.find((d) => d.day === weekday);
  return day?.open && day.close ? { open: toMinutes(day.open), close: toMinutes(day.close) } : null;
}

/** Adds up the order and lists any problems with the amounts. */
export function priceOrder(cart: Cart, s: Settings) {
  const errors: string[] = [];
  const lines: { name: string; detail: string; lb: number; cents: number }[] = [];
  const amount = (id: string, name: string) => {
    const n = cart[id] ?? 0;
    if (Number.isSafeInteger(n) && n >= 0) return n;
    errors.push(`${name}: enter a whole number, 0 or more.`);
    return 0;
  };

  let regularLb = 0;
  for (const p of s.regular) {
    const qty = amount(p.id, p.name);
    if (!qty) continue;
    regularLb += qty * p.lb;
    lines.push({ name: p.name, detail: `Quantity ${qty}`, lb: qty * p.lb, cents: qty * p.cents });
  }
  let dryLb = 0;
  for (const f of s.dryIce.forms) {
    const lb = amount(f.id, f.name);
    if (!lb) continue;
    dryLb += lb;
    lines.push({ name: f.name, detail: `${lb} lb`, lb, cents: lb * f.centsPerLb });
  }

  if (dryLb > 0 && dryLb < s.dryIce.minLb) errors.push(`Dry ice has a ${s.dryIce.minLb} lb minimum. You have ${dryLb} lb.`);
  if (dryLb > s.dryIce.maxLb) errors.push(`Dry ice has a ${s.dryIce.maxLb} lb maximum. You have ${dryLb} lb.`);
  if (!lines.length && !errors.length) errors.push("Add at least one product.");

  return { lines, errors, regularLb, dryLb, totalLb: regularLb + dryLb, totalCents: lines.reduce((sum, l) => sum + l.cents, 0) };
}

/** True up to AND including the cutoff minute. A new day starts at midnight. */
export function beforeCutoff(now: Now, week: Day[], s: Settings): boolean {
  const today = hoursOn(now.date, week, s);
  return today !== null && now.minutes <= today.close - s.pickup.cutoffMinutesBeforeClose;
}

function slots(first: number, last: number, step: number) {
  const out: number[] = [];
  for (let t = first; t <= last; t += step) out.push(t);
  return out;
}

/** Every pickup day and time this order may use. */
export function pickupDays(now: Now, dryLb: number, week: Day[], s: Settings): PickupDay[] {
  const { maxDaysAhead, coolerLastTime, slotMinutes, afterCloseAllowsFutureCooler } = s.pickup;
  const early = beforeCutoff(now, week, s);
  const coolerOk = dryLb === 0 || s.dryIce.coolerAllowed;
  const days: PickupDay[] = [];

  // Inside the store on the next open day: after the cutoff, and for all dry ice orders
  if (!early || !coolerOk) {
    for (let i = 1; i <= 14; i++) {
      const date = addDays(now.date, i);
      const h = hoursOn(date, week, s);
      if (!h) continue;
      days.push({ location: "store", date, times: slots(h.open, h.close - slotMinutes, slotMinutes) });
      break;
    }
  }
  // Outside cooler, after closing
  if (coolerOk && (early || afterCloseAllowsFutureCooler)) {
    for (let i = early ? 0 : 1; i <= maxDaysAhead; i++) {
      const date = addDays(now.date, i);
      const h = hoursOn(date, week, s);
      if (!h) continue;
      const times = slots(h.close, toMinutes(coolerLastTime), slotMinutes);
      if (times.length) days.push({ location: "cooler", date, times });
    }
  }
  return days;
}

export function checkCustomer(c: Customer) {
  const errors: Partial<Record<keyof Customer, string>> = {};
  if (!c.name.trim()) errors.name = "Enter a name.";
  if (!/^1?\d{10}$/.test(c.phone.replace(/\D/g, ""))) errors.phone = "Enter a 10-digit phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) errors.email = "Enter a valid email address.";
  return errors;
}

/** Is this day, time and place still offered? (Doesn't check the cooler limit.) */
export function pickupAvailable(cart: Cart, pickup: Pickup, now: Now, week: Day[], s: Settings): boolean {
  return pickupDays(now, priceOrder(cart, s).dryLb, week, s).some(
    (d) => d.location === pickup.location && d.date === pickup.date && d.times.includes(pickup.time),
  );
}

/** Problems with the pickup choice. bookedLb = pounds already sold for that cooler date. */
export function checkPickup(cart: Cart, pickup: Pickup | null, now: Now, week: Day[], s: Settings, bookedLb = 0): string[] {
  if (!pickup) return ["Choose a pickup date and time."];
  const { totalLb } = priceOrder(cart, s);
  if (!pickupAvailable(cart, pickup, now, week, s)) return ["That pickup choice is no longer available. Please choose again."];
  if (pickup.location === "cooler" && bookedLb + totalLb > s.pickup.coolerCapLb) {
    return [`The cooler holds ${s.pickup.coolerCapLb} lb per pickup date, and this order would bring it to ${bookedLb + totalLb} lb. Lower the amount or call the store.`];
  }
  return [];
}

/** The final check before payment. An empty list means the order may continue. */
export function checkOrder(
  o: { cart: Cart; pickup: Pickup | null; customer: Customer; accepted: boolean },
  now: Now, week: Day[], s: Settings, bookedLb = 0,
): string[] {
  const errors = [
    ...priceOrder(o.cart, s).errors,
    ...checkPickup(o.cart, o.pickup, now, week, s, bookedLb),
    ...Object.values(checkCustomer(o.customer)),
  ];
  if (o.pickup?.location === "cooler" && !o.accepted) errors.push("Check the box to accept the After-Hours Pickup Notice.");
  return errors;
}
