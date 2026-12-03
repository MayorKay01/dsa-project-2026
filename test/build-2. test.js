import test from "node:test";
import assert from "node:assert/strict";

import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries,
  bookTickets,
} from "../src/domain/inventory.js";

import {
  filterEvents,
  sortEvents,
  searchEvents,
} from "../src/domain/eventSearch.js";

import { mergeSort } from "../src/domain/sorting.js";

// Shared test helpers

function createPublishedEvent(store, options = {}) {
  const event = createEvent(store, {
    title: options.title ?? "Test Event",
    city: options.city ?? "Lagos",
    venue: options.venue ?? "Tech Hub",
    startsAt: options.startsAt ?? "2026-12-05T17:00:00.000Z",
  });

  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: options.priceCents ?? 500000,
    capacity: options.capacity ?? 100,
  });

  publishEvent(store, event.id);

  return { event, tier };
}

function expectCode(callback, code) {
  assert.throws(callback, (error) => error.code === code);
}

// S02 — Create an Event

test("S02: creates an event as a draft with a new ID", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    venue: "Tech Hub",
    startsAt: "2026-12-05T17:00:00.000Z",
  });

  assert.ok(event.id);
  assert.equal(event.status, "draft");
  assert.equal(store.events.get(event.id), event);
  assert.deepEqual(listEventSummaries(store), []);
});

test("S02: rejects missing title or city and invalid dates", () => {
  const store = createStore();

  expectCode(
    () =>
      createEvent(store, {
        city: "Lagos",
        startsAt: "2026-12-05T17:00:00.000Z",
      }),
    "VALIDATION",
  );

  expectCode(
    () =>
      createEvent(store, {
        title: "Test Event",
        startsAt: "2026-12-05T17:00:00.000Z",
      }),
    "VALIDATION",
  );

  expectCode(
    () =>
      createEvent(store, {
        title: "Test Event",
        city: "Lagos",
        startsAt: "not-a-date",
      }),
    "VALIDATION",
  );

  assert.equal(store.events.size, 0);
});

// S03 — Add Ticket Tiers

test("S03: adds a ticket tier with correct price and capacity", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    startsAt: "2026-12-05T17:00:00.000Z",
  });

  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: 500000,
    capacity: 100,
  });

  assert.equal(tier.name, "General");
  assert.equal(tier.priceCents, 500000);
  assert.equal(tier.capacity, 100);
  assert.equal(tier.sold, 0);
  assert.equal(tier.capacity - tier.sold, 100);
});

test("S03: rejects fractional prices and invalid capacities", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "Test Event",
    city: "Lagos",
    startsAt: "2026-12-05T17:00:00.000Z",
  });

  expectCode(
    () =>
      addTier(store, event.id, {
        name: "General",
        priceCents: 500.5,
        capacity: 100,
      }),
    "VALIDATION",
  );

  expectCode(
    () =>
      addTier(store, event.id, {
        name: "General",
        priceCents: 500000,
        capacity: 0,
      }),
    "VALIDATION",
  );

  assert.equal(store.tiers.size, 0);
});

test("S03: rejects a nonexistent event ID", () => {
  const store = createStore();

  expectCode(
    () =>
      addTier(store, "missing-event", {
        name: "General",
        priceCents: 500000,
        capacity: 100,
      }),
    "NOT_FOUND",
  );
});

// S04 — Publish and Unpublish Events

test("S04: publishing makes an event publicly visible", () => {
  const store = createStore();
  const { event } = createPublishedEvent(store);

  assert.equal(event.status, "published");
  assert.equal(listEventSummaries(store).length, 1);
});

test("S04: unpublishing hides an event from the public list", () => {
  const store = createStore();
  const { event } = createPublishedEvent(store);

  unpublishEvent(store, event.id);

  assert.equal(event.status, "draft");
  assert.deepEqual(listEventSummaries(store), []);
});

test("S04: cannot publish an event without ticket tiers", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "No Tickets Event",
    city: "Lagos",
    startsAt: "2026-12-05T17:00:00.000Z",
  });

  expectCode(() => publishEvent(store, event.id), "INVALID_STATE");

  assert.equal(event.status, "draft");
  assert.deepEqual(listEventSummaries(store), []);
});

// S05 — Search, Filter and Sort Events

function sampleEvents() {
  return [
    {
      id: "1",
      title: "Lagos Tech Meetup",
      city: "Lagos",
      venue: "Tech Hub",
      startsAt: "2026-12-05T17:00:00.000Z",
      tiers: [{ priceCents: 500000, capacity: 100, sold: 20 }],
    },
    {
      id: "2",
      title: "Abuja Jazz Night",
      city: "Abuja",
      venue: "Jazz Centre",
      startsAt: "2026-12-10T19:00:00.000Z",
      tiers: [{ priceCents: 300000, capacity: 50, sold: 10 }],
    },
    {
      id: "3",
      title: "Ibadan Music Festival",
      city: "Ibadan",
      venue: "City Hall",
      startsAt: "2026-12-08T18:00:00.000Z",
      tiers: [],
    },
  ];
}

test("S05: searches event titles without case sensitivity", () => {
  const results = searchEvents(sampleEvents(), { q: "JAZZ" });

  assert.deepEqual(
    results.map((event) => event.title),
    ["Abuja Jazz Night"],
  );
});

test("S05: searches event venues", () => {
  const results = filterEvents(sampleEvents(), {
    q: "jazz centre",
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Abuja Jazz Night");
});

test("S05: filters cities using case-insensitive exact matches", () => {
  const results = filterEvents(sampleEvents(), {
    city: "LAGOS",
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Lagos Tech Meetup");

  const partialMatch = filterEvents(sampleEvents(), {
    city: "Lag",
  });

  assert.equal(partialMatch.length, 0);
});

test("S05: filters by maximum ticket price and excludes events without tiers", () => {
  const results = filterEvents(sampleEvents(), {
    maxPriceCents: 400000,
  });

  assert.deepEqual(
    results.map((event) => event.title),
    ["Abuja Jazz Night"],
  );
});

test("S05: sorts events by cheapest ticket price first", () => {
  const results = sortEvents(sampleEvents(), "price");

  assert.deepEqual(
    results.map((event) => event.title),
    ["Abuja Jazz Night", "Lagos Tech Meetup", "Ibadan Music Festival"],
  );
});

test("S05: sorts events by earliest date first", () => {
  const results = sortEvents(sampleEvents(), "date");

  assert.deepEqual(
    results.map((event) => event.title),
    ["Lagos Tech Meetup", "Ibadan Music Festival", "Abuja Jazz Night"],
  );
});

test("S05: sorts events with the same date by title", () => {
  const events = [
    {
      id: "2",
      title: "Zulu Event",
      startsAt: "2026-12-05T12:00:00.000Z",
      tiers: [],
    },
    {
      id: "1",
      title: "Alpha Event",
      startsAt: "2026-12-05T17:00:00.000Z",
      tiers: [],
    },
  ];

  const results = sortEvents(events, "date");

  assert.deepEqual(
    results.map((event) => event.title),
    ["Alpha Event", "Zulu Event"],
  );
});

test("S05: date-only end date includes events at 5 PM", () => {
  const events = sampleEvents();

  const results = filterEvents(events, {
    to: "2026-12-05",
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Lagos Tech Meetup");
});

test("S05: rejects invalid dates, fractional prices and unknown sorting options", () => {
  const events = sampleEvents();

  expectCode(
    () => filterEvents(events, { from: "invalid-date" }),
    "VALIDATION",
  );

  expectCode(
    () => filterEvents(events, { maxPriceCents: 500.5 }),
    "VALIDATION",
  );

  expectCode(() => sortEvents(events, "popularity"), "VALIDATION");
});

test("S05: sorting and filtering do not modify the original list", () => {
  const events = sampleEvents();
  const original = structuredClone(events);

  sortEvents(events, "date");
  sortEvents(events, "price");
  filterEvents(events, { city: "Lagos" });
  searchEvents(events, { q: "Jazz" }, "date");

  assert.deepEqual(events, original);
});

test("S05: sorting handles an empty list", () => {
  assert.deepEqual(sortEvents([], "date"), []);
  assert.deepEqual(sortEvents([], "price"), []);
  assert.deepEqual(sortEvents([], "availability"), []);
});

test("S05: availability sorting places the most available first", () => {
  const results = sortEvents(sampleEvents(), "availability");

  assert.deepEqual(
    results.map((event) => event.title),
    ["Lagos Tech Meetup", "Abuja Jazz Night", "Ibadan Music Festival"],
  );
});

test("S05: onlyAvailable excludes sold-out events", () => {
  const events = sampleEvents();
  events[0].tiers[0].sold = 100;

  const results = filterEvents(events, { onlyAvailable: true });

  assert.deepEqual(
    results.map((event) => event.title),
    ["Abuja Jazz Night"],
  );
});

// Sorting algorithm stability

test("mergeSort is stable and does not modify its input", () => {
  const items = [
    { name: "First", score: 10 },
    { name: "Second", score: 5 },
    { name: "Third", score: 10 },
    { name: "Fourth", score: 5 },
  ];

  const original = structuredClone(items);

  const results = mergeSort(items, (a, b) => a.score - b.score);

  assert.deepEqual(
    results.map((item) => item.name),
    ["Second", "Fourth", "First", "Third"],
  );

  assert.deepEqual(items, original);
  assert.notEqual(results, items);
});

// S06 — Book Tickets

test("S06: creates a pending booking and updates remaining seats", () => {
  const store = createStore();
  const { tier } = createPublishedEvent(store, { capacity: 3 });

  const booking = bookTickets(store, tier.id, 2, {
    name: "Ada",
  });

  assert.equal(booking.status, "pending");
  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalCents, 1000000);
  assert.equal(tier.capacity - tier.sold, 1);
});

test("S06: sold-out booking makes no changes", () => {
  const store = createStore();
  const { tier } = createPublishedEvent(store, { capacity: 1 });

  const originalSold = tier.sold;
  const originalBookings = store.bookings.size;

  expectCode(
    () => bookTickets(store, tier.id, 2, { name: "Bayo" }),
    "SOLD_OUT",
  );

  assert.equal(tier.sold, originalSold);
  assert.equal(store.bookings.size, originalBookings);
});

test("S06: rejects zero, negative, fractional and excessive quantities", () => {
  const store = createStore();
  const { tier } = createPublishedEvent(store, { capacity: 100 });

  for (const quantity of [0, -1, 1.5, 11]) {
    expectCode(
      () =>
        bookTickets(store, tier.id, quantity, {
          name: "Test Customer",
        }),
      "VALIDATION",
    );
  }

  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, 0);
});
