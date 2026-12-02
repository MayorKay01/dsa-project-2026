import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  findBookingByReference,
} from "../src/domain/inventory.js";

const store = createStore();

const event = createEvent(store, {
  title: "Benchmark Event",
  city: "Lagos",
  startsAt: "2027-01-15T10:00:00.000Z",
});

const tier = addTier(store, event.id, {
  name: "Regular",
  priceCents: 500000,
  capacity: 10000,
});

let targetBooking;

for (let i = 0; i < 10000; i++) {
  const booking = bookTickets(store, tier.id, 1, {
    name: `Customer ${i}`,
  });

  if (i === 9999) {
    targetBooking = booking;
  }
}

const start = performance.now();

const result = findBookingByReference(store, targetBooking.reference);

const end = performance.now();

console.log("Found booking:", Boolean(result));
console.log(`Lookup time: ${(end - start).toFixed(4)} ms`);
console.log("Bookings stored:", store.bookings.size);
