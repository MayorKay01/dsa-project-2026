import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  bookTickets,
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
  capacity: 100000,
});

publishEvent(store, event.id);

// Create 100,000 bookings.
for (let i = 0; i < 100000; i++) {
  bookTickets(store, tier.id, 1, {
    name: `Customer ${i}`,
  });
}

const bookingsArray = Array.from(store.bookings.values());

// Prepare 500 references spread across the bookings.
const lookupReferences = [];

for (let i = 0; i < 500; i++) {
  const index = Math.floor((i * 99999) / 499);
  lookupReferences.push(bookingsArray[index].reference);
}

// Benchmark Array.find().
const arrayStart = performance.now();

let arrayFound = 0;

for (const reference of lookupReferences) {
  const result = bookingsArray.find(
    (booking) => booking.reference === reference,
  );

  if (result) arrayFound++;
}

const arrayEnd = performance.now();

// Benchmark Map.get().
const mapStart = performance.now();

let mapFound = 0;

for (const reference of lookupReferences) {
  const result = store.bookingsByReference.get(reference);

  if (result) mapFound++;
}

const mapEnd = performance.now();

console.log("Bookings stored:", store.bookings.size);
console.log("Lookups performed:", lookupReferences.length);
console.log("");
console.log("Array.find():");
console.log("Found:", arrayFound);
console.log(`Time: ${(arrayEnd - arrayStart).toFixed(4)} ms`);
console.log("");
console.log("Map.get():");
console.log("Found:", mapFound);
console.log(`Time: ${(mapEnd - mapStart).toFixed(4)} ms`);
