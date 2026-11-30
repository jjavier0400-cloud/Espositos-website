// =============================================================================
//  ONLINE ORDERING SETTINGS (LOCAL DEMO ONLY)
// -----------------------------------------------------------------------------
//  Store hours are NOT here. They come from `hours` in site.ts.
//  Prices are in cents: 250 means $2.50.
//  Anything marked SAMPLE or UNCONFIRMED needs the owner's answer before launch.
// =============================================================================
export const ordering = {
  // true  -> the button and /order/ page work with `npm run dev` on this computer
  // false -> both are hidden
  // A regular build (`npm run build`) always leaves them out, even when this is true.
  localDemo: true as boolean,

  regular: [
    { id: "bag40", name: "40 lb bag of cubed ice", cents: 1000, lb: 40 },
    { id: "sleeve", name: "Sleeve of cubed ice (8 x 5 lb)", cents: 1200, lb: 40 },
    { id: "bag16", name: "16 lb bag of cubed ice", cents: 500, lb: 16 },
    { id: "bag5", name: "5 lb bag of cubed ice", cents: 250, lb: 5 },
  ],

  dryIce: {
    forms: [
      { id: "pellets", name: "Dry ice pellets", centsPerLb: 150 },
      { id: "blocks", name: "Dry ice blocks", centsPerLb: 140 },
    ],
    // UNCONFIRMED: limits apply to pellets + blocks together, in whole pounds
    minLb: 10,
    maxLb: 100,
    coolerAllowed: false as boolean, // false -> any order with dry ice is store pickup
    showWarning: true as boolean,    // pending the owner's OK
    taxConfirmed: false as boolean,  // the demo adds no tax; get the accountant's answer before launch
  },

  pickup: {
    cutoffMinutesBeforeClose: 30,
    coolerCapLb: 300, // UNCONFIRMED guess, per pickup date
    afterCloseAllowsFutureCooler: false as boolean, // UNCONFIRMED
    maxDaysAhead: 14,        // SAMPLE: how far ahead cooler orders can be placed
    coolerLastTime: "20:00", // SAMPLE: last cooler pickup time (the first is closing time)
    slotMinutes: 30,         // SAMPLE: minutes between pickup times
    closedDates: [] as string[], // holidays, for example ["2026-12-25"]
  },

  // The owner's wording. Don't change it without approval.
  coolerNotice: {
    title: "After-Hours Pickup Notice",
    paragraphs: [
      "After-hours pickup is available for prepaid orders only. Orders will be placed in a designated cooler outside the facility for customer pickup.",
      "Please note: Once the order is placed outside, the customer assumes responsibility for any product loss, leaking, or dry ice sublimation (evaporation). We are not responsible for product deterioration after placement.",
      "No refunds for orders that are not picked up.",
    ],
  },

  // DRAFT: not approved by the owner.
  dryIceWarning: {
    title: "Dry Ice Safety",
    paragraphs: [
      "Dry ice is extremely cold and can cause serious burns. Wear insulated gloves and never touch it with bare skin. Keep it away from children and pets. Never eat it or put it in drinks.",
      "Dry ice releases carbon dioxide gas, which can make it hard to breathe. Use and store it only in well-ventilated areas. When driving, keep it away from passengers and bring in fresh air. Do not recirculate the air. Never leave people or pets in a vehicle with dry ice.",
      "Never seal dry ice in an airtight container. It could burst. Use a vented, insulated container, not a household freezer.",
      "If anyone feels dizzy or has trouble breathing, move to fresh air right away if it is safe, and call 911. Do not enter an area where gas may have built up.",
    ],
  },

  // Made-up details. 555-01xx numbers and example.com are reserved for examples.
  sampleCustomer: { name: "Alex Sample", phone: "(973) 555-0142", email: "alex.sample@example.com" },
};
