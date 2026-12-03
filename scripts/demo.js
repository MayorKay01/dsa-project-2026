import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  bookTickets,
  joinWaitlist,
  findBookingByReference,
  cancelBooking,
} from "../src/domain/inventory.js";

const store = createStore();

const event = createEvent(store, {
  title: "JavaScript Developer Meetup",
  city: "Lagos",
  venue: "Tech Hub",
  startsAt: "2027-01-15T10:00:00.000Z",
});

console.log("Event created:", event.status);

const tier = addTier(store, event.id, {
  name: "Regular",
  priceCents: 500000,
  capacity: 3,
});

publishEvent(store, event.id);

console.log("Event published:", event.status);

// Ada books 2 tickets.
const adaBooking = bookTickets(store, tier.id, 2, {
  name: "Ada",
});

console.log("Ada's booking:", adaBooking);

// Bayo tries to book 2, but only 1 seat remains.
try {
  bookTickets(store, tier.id, 2, { name: "Bayo" });
} catch (error) {
  console.log("Bayo's booking rejected:", error.code);
}

// Chidi books the final seat.
const finalBooking = bookTickets(store, tier.id, 1, {
  name: "Chidi",
});

console.log("Event is now sold out.");

// Two customers join the waitlist.
const first = joinWaitlist(store, tier.id, "user-004", 1);
const second = joinWaitlist(store, tier.id, "user-005", 1);

console.log("First waitlist position:", first.position);
console.log("Second waitlist position:", second.position);

// Look up Ada's booking.
console.log(
  "Booking lookup:",
  findBookingByReference(store, adaBooking.reference),
);

// Ada cancels her booking.
cancelBooking(store, adaBooking.id);

console.log("Ada cancelled her booking.");
console.log("Seats remaining:", tier.capacity - tier.sold);
console.log("Next waitlist customer:", store.waitlists.get(tier.id).peek());
