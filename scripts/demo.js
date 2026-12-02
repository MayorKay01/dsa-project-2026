import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  joinWaitlist,
  findBookingByReference,
} from "../src/domain/inventory.js";

const store = createStore();

const event = createEvent(store, {
  title: "JavaScript Developer Meetup",
  city: "Lagos",
  venue: "Tech Hub",
  startsAt: "2027-01-15T10:00:00.000Z",
});

const tier = addTier(store, event.id, {
  name: "Regular",
  priceCents: 500000,
  capacity: 2,
});

const booking = bookTickets(store, tier.id, 2, {
  name: "Mayor",
});

console.log("Booking created:", booking);
console.log(
  "Booking lookup:",
  findBookingByReference(store, booking.reference),
);

const waitlistEntry = joinWaitlist(store, tier.id, "user-002", 1);

console.log("Waitlist position:", waitlistEntry.position);
