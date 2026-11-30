// Runs the demo order screens. Everything stays in memory and disappears on reload.
// No network requests, cookies or browser storage are used.
import { ordering as s } from "../data/ordering";
import { hours, business } from "../data/site";
import { prettyTime } from "../lib/hours";
import {
  beforeCutoff, checkCustomer, checkOrder, checkPickup, hoursOn, pickupAvailable, pickupDays, priceOrder,
  type Cart, type Customer, type Now, type Pickup,
} from "../lib/ordering";

const root = document.getElementById("od")!;
const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
const $$ = <T extends HTMLElement = HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)];

const steps = ["products", "pickup", "details", "notice", "review", "done"] as const;
type Step = (typeof steps)[number];

let step: Step = "products";
let demoNow: Now | null = null; // null = use the real time
let pickup: Pickup | null = null;
let acceptedAt = "";

const dateEl = $<HTMLSelectElement>("#od-date");
const timeEl = $<HTMLSelectElement>("#od-time");
const clockEl = $<HTMLInputElement>("#od-now");
const acceptEl = $<HTMLInputElement>("[data-accept]");
const nextBtn = $<HTMLButtonElement>("[data-next]");
const backBtn = $<HTMLButtonElement>("[data-back]");

// ---- Formatting -------------------------------------------------------------
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const timeText = (m: number) => prettyTime(hhmm(m));
const dateText = (date: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" })
    .format(new Date(`${date}T12:00:00Z`));
const placeText = (p: Pickup) => (p.location === "cooler" ? "Outside cooler" : "Inside the store");

// ---- Current order ----------------------------------------------------------
function now(): Now {
  if (demoNow) return demoNow;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: hours.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}
const cart = (): Cart => Object.fromEntries(
  $$<HTMLInputElement>("[data-product]").map((el) =>
    [el.dataset.product!, el.validity.badInput ? NaN : Number(el.value || 0)]),
);
const customer = () => Object.fromEntries(
  $$<HTMLInputElement>("[data-customer]").map((el) => [el.dataset.customer!, el.value.trim()]),
) as Customer;

// ---- Errors -----------------------------------------------------------------
function showErrors(errors: string[]) {
  const box = $("[data-errors]");
  box.replaceChildren(...errors.map((text) => {
    const p = document.createElement("p");
    p.textContent = text;
    return p;
  }));
  box.hidden = errors.length === 0;
  if (errors.length) box.focus();
}

// ---- Demo clock -------------------------------------------------------------
function refreshClock() {
  const n = now();
  $("[data-clock]").textContent = `${dateText(n.date)}, ${timeText(n.minutes)}${demoNow ? " (demo time)" : " (real time)"}`;
  if (document.activeElement !== clockEl) clockEl.value = `${n.date}T${hhmm(n.minutes)}`;

  const today = hoursOn(n.date, hours.week, s);
  let rule = "Closed today: regular ice is next-open-day store pickup.";
  if (today) {
    const cutoff = timeText(today.close - s.pickup.cutoffMinutesBeforeClose);
    rule = beforeCutoff(n, hours.week, s)
      ? `Up to the ${cutoff} cutoff: regular ice can be picked up from the cooler today or later.`
      : `After the ${cutoff} cutoff: regular ice is next-open-day store pickup.`;
    if (!beforeCutoff(n, hours.week, s) && s.pickup.afterCloseAllowsFutureCooler) rule += " Future cooler dates are also allowed.";
  }
  $("[data-rule]").textContent = rule;
}

/** After the clock changes, drop a pickup choice that's no longer allowed. */
function clockChanged() {
  refreshClock();
  if (step === "products" || step === "done") return;
  const stale = pickup !== null && !pickupAvailable(cart(), pickup, now(), hours.week, s);
  if (stale) clearPickup();
  if (step === "pickup") fillDates();
  else if (stale) {
    show("pickup");
    showErrors(["The time changed, so your pickup choice is no longer available. Please choose again."]);
  }
}

function clearPickup() {
  pickup = null;
  acceptEl.checked = false;
  acceptedAt = "";
}

// ---- Pickup choices ---------------------------------------------------------
const days = () => pickupDays(now(), priceOrder(cart(), s).dryLb, hours.week, s);

function option(value: string, text: string) {
  const el = document.createElement("option");
  el.value = value;
  el.textContent = text;
  return el;
}
function fillDates() {
  const all = days();
  const { dryLb } = priceOrder(cart(), s);
  dateEl.replaceChildren(option("", "Choose a date"), ...all.map((d) =>
    option(`${d.location}|${d.date}`, `${dateText(d.date)} - ${d.location === "cooler" ? "outside cooler" : "inside store"}`)));
  dateEl.value = pickup ? `${pickup.location}|${pickup.date}` : "";
  if (!dateEl.value && all.length === 1) dateEl.value = `${all[0].location}|${all[0].date}`;
  $("[data-sample]").hidden = false;
  $("[data-pickup-why]").textContent =
    dryLb > 0 && !s.dryIce.coolerAllowed
      ? "Your order includes dry ice, so you'll pick up the whole order inside the store on the next open day."
      : beforeCutoff(now(), hours.week, s)
        ? "You can pick up from the outside cooler after the store closes. Choose today or a later date."
        : s.pickup.afterCloseAllowsFutureCooler
          ? "Choose next-open-day pickup inside the store, or a future outside cooler date."
          : "It's past today's cutoff, so pickup is inside the store on the next open day, during open hours.";
  fillTimes();
}
function fillTimes() {
  const day = days().find((d) => `${d.location}|${d.date}` === dateEl.value);
  timeEl.replaceChildren(option("", day ? "Choose a time" : "Choose a date first"), ...(day?.times ?? []).map((t) => option(String(t), timeText(t))));
  timeEl.disabled = !day;
  const keep = pickup && day && pickup.date === day.date && pickup.location === day.location && day.times.includes(pickup.time);
  timeEl.value = keep ? String(pickup!.time) : "";
}
function readPickup() {
  const [location, date] = dateEl.value.split("|");
  const next: Pickup | null = date && timeEl.value ? { location: location as Pickup["location"], date, time: Number(timeEl.value) } : null;
  // Accepting the notice applies to one pickup choice, so a new choice needs a new check
  if (JSON.stringify(next) !== JSON.stringify(pickup)) {
    clearPickup();
    pickup = next;
  }
}

// ---- Order summary and alert previews --------------------------------------
function summaryRows(): [string, string][] {
  const order = priceOrder(cart(), s);
  const c = customer();
  const rows: [string, string][] = order.lines.map((l) => [l.name, `${l.detail} (${l.lb} lb) - ${money(l.cents)}`]);
  rows.push(["Total weight", `${order.totalLb} lb`]);
  rows.push([
    order.dryLb > 0 && !s.dryIce.taxConfirmed ? "Demo total (dry ice tax not decided)" : "Total",
    money(order.totalCents),
  ]);
  rows.push(
    ["Pickup", `${dateText(pickup!.date)}, ${timeText(pickup!.time)}`],
    ["Location", placeText(pickup!)],
    ["Name", c.name], ["Phone", c.phone], ["Email", c.email],
  );
  if (pickup!.location === "cooler") rows.push(["Notice accepted", `${acceptedAt} (New Jersey time)`]);
  return rows;
}
function fillList(target: HTMLElement) {
  const dl = document.createElement("dl");
  for (const [label, value] of summaryRows()) {
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    dl.append(dt, dd);
  }
  target.replaceChildren(dl);
}
function fillDone() {
  fillList($("[data-confirmation]"));
  const order = priceOrder(cart(), s);
  const c = customer();
  const when = `${dateText(pickup!.date)}, ${timeText(pickup!.time)}`;
  $("[data-email]").textContent = [
    "Subject: DEMO - New paid order", "",
    ...summaryRows().map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
  $("[data-text]").textContent = [
    "DEMO - New paid order", `${c.name}, ${c.phone}, ${c.email}`,
    ...order.lines.map((l) => `${l.name}: ${l.detail}, ${l.lb} lb`),
    `Weight: ${order.totalLb} lb. ${order.dryLb > 0 && !s.dryIce.taxConfirmed ? "Demo total, dry ice tax not decided" : "Total"}: ${money(order.totalCents)}`,
    `Pickup: ${when}`, placeText(pickup!),
  ].join("\n");
  const open = hoursOn(pickup!.date, hours.week, s)!.open;
  $("[data-reminder]").textContent = pickup!.date > now().date
    ? `Reminder preview (not sent): the owner would be reminded on ${dateText(pickup!.date)} at ${timeText(open)}, when the store opens. The owner still needs to confirm this timing.`
    : "This is a same-day order, so there's no reminder.";
}

// ---- Moving between screens -------------------------------------------------
function show(next: Step, focus = true) {
  step = next;
  showErrors([]);
  $$("[data-step]").forEach((el) => (el.hidden = el.dataset.step !== step));
  const i = steps.indexOf(step);
  $("[data-progress]").textContent = step === "done" ? "" : `Step ${i + 1} of ${steps.length - 1}`;
  backBtn.hidden = step === "products" || step === "done";
  nextBtn.textContent = step === "review" ? "Simulate payment" : step === "done" ? "Start over" : "Continue";

  if (step === "pickup") fillDates();
  if (step === "notice") {
    const cooler = pickup?.location === "cooler";
    $("[data-cooler-only]").hidden = !cooler;
    $("[data-store-only]").hidden = cooler;
    $("[data-dry-only]").hidden = !(s.dryIce.showWarning && priceOrder(cart(), s).dryLb > 0);
  }
  if (step === "review") fillList($("[data-summary]"));
  if (step === "done") fillDone();

  if (focus) {
    const heading = $(`[data-step="${step}"] h1`);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start", behavior: "instant" });
  }
}

/** Problems on the current screen. An empty list means the customer may continue. */
function problems(): string[] {
  if (step === "products") return priceOrder(cart(), s).errors;
  if (step === "pickup") {
    readPickup();
    return checkPickup(cart(), pickup, now(), hours.week, s);
  }
  if (step === "details") {
    const errors = checkCustomer(customer());
    $$<HTMLInputElement>("[data-customer]").forEach((el) => {
      const message = errors[el.dataset.customer as keyof Customer] ?? "";
      el.setAttribute("aria-invalid", String(Boolean(message)));
      $(`#${el.id}-err`).textContent = message;
    });
    return Object.values(errors);
  }
  if (step === "notice" && pickup?.location === "cooler" && !acceptEl.checked) {
    return ["Check the box to accept the After-Hours Pickup Notice."];
  }
  if (step === "review") {
    return checkOrder({ cart: cart(), pickup, customer: customer(), accepted: acceptEl.checked }, now(), hours.week, s);
  }
  return [];
}

function startOver() {
  $$<HTMLInputElement>("[data-product]").forEach((el) => (el.value = "0"));
  $$<HTMLInputElement>("[data-customer]").forEach((el) => {
    el.value = s.sampleCustomer[el.dataset.customer as keyof Customer];
    el.setAttribute("aria-invalid", "false");
    $(`#${el.id}-err`).textContent = "";
  });
  clearPickup();
  updateTotal();
  show("products");
}

function updateTotal() {
  const order = priceOrder(cart(), s);
  $("[data-total]").textContent = money(order.totalCents);
  $("[data-weight]").textContent = order.totalLb
    ? `(${order.totalLb} lb${order.dryLb > 0 && !s.dryIce.taxConfirmed ? "; dry ice tax not decided" : ""})`
    : "";
}

nextBtn.addEventListener("click", () => {
  if (step === "done") return startOver();
  clockChanged(); // the cutoff may have passed while this screen was open
  if (!pickup && !["products", "pickup"].includes(step)) return;
  const errors = problems();
  if (errors.length) return showErrors(errors);
  show(steps[steps.indexOf(step) + 1]);
});
backBtn.addEventListener("click", () => {
  if (step === "pickup") readPickup();
  show(steps[steps.indexOf(step) - 1]);
});
$$("[data-product]").forEach((el) => el.addEventListener("input", updateTotal));
dateEl.addEventListener("change", fillTimes);
timeEl.addEventListener("change", readPickup);
acceptEl.addEventListener("change", () => {
  const n = now();
  acceptedAt = acceptEl.checked ? `${dateText(n.date)}, ${timeText(n.minutes)}` : "";
});

clockEl.addEventListener("change", () => {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(clockEl.value);
  if (!match) return refreshClock();
  demoNow = { date: match[1], minutes: Number(match[2]) * 60 + Number(match[3]) };
  clockChanged();
});
$$("[data-preset]").forEach((btn) => btn.addEventListener("click", () => {
  const preset = btn.dataset.preset;
  const { date } = now();
  const today = hoursOn(date, hours.week, s);
  if (preset === "real") demoNow = null;
  else if (!today) return showErrors(["The store is closed on that date. Choose another date first."]);
  else {
    const cutoff = today.close - s.pickup.cutoffMinutesBeforeClose;
    demoNow = { date, minutes: preset === "before" ? cutoff : preset === "after" ? cutoff + 1 : today.close + 1 };
  }
  clockChanged();
}));
setInterval(() => { if (!demoNow) clockChanged(); }, 30_000);

document.title = `DEMO: Order Online | ${business.shortName}`;
refreshClock();
updateTotal();
show("products", false);
