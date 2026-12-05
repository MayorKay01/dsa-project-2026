import { events, bookings } from "./mockData.js";

const delay = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));

const validSortOptions = ["date", "price", "availability"];

function compareEventsByTitleAndId(a, b) {
  const titleComparison = a.title.localeCompare(b.title);

  if (titleComparison !== 0) {
    return titleComparison;
  }

  return a.id.localeCompare(b.id);
}

function validateDate(value, fieldName) {
  if (!value) return;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} must be a valid date.`);
  }
}

export async function listEvents(filters = {}) {
  await delay();

  if (filters.sortBy && !validSortOptions.includes(filters.sortBy)) {
    throw new Error("Invalid sort option.");
  }

  validateDate(filters.fromDate, "Start date");
  validateDate(filters.toDate, "End date");

  if (
    filters.maxPrice !== undefined &&
    filters.maxPrice !== "" &&
    (!Number.isSafeInteger(Number(filters.maxPrice)) ||
      Number(filters.maxPrice) < 0)
  ) {
    throw new Error("Maximum price must be a non-negative whole number.");
  }

  let result = events.filter((event) => event.status === "published");

  if (filters.search) {
    const search = filters.search.toLowerCase();

    result = result.filter(
      (event) =>
        event.title.toLowerCase().includes(search) ||
        event.venue.toLowerCase().includes(search),
    );
  }

  if (filters.city) {
    result = result.filter(
      (event) => event.city.toLowerCase() === filters.city.toLowerCase(),
    );
  }

  if (filters.maxPrice !== undefined && filters.maxPrice !== "") {
    result = result.filter((event) =>
      event.tiers.some((tier) => tier.priceCents <= Number(filters.maxPrice)),
    );
  }

  if (filters.fromDate) {
    result = result.filter(
      (event) => new Date(event.startsAt) >= new Date(filters.fromDate),
    );
  }

  if (filters.toDate) {
    const endDate = new Date(`${filters.toDate}T23:59:59.999`);

    result = result.filter((event) => new Date(event.startsAt) <= endDate);
  }

  if (filters.onlyAvailable) {
    result = result.filter((event) =>
      event.tiers.some((tier) => tier.sold < tier.capacity),
    );
  }

  // Always sort a copy, not the original events array.
  result = [...result];

  if (filters.sortBy === "date") {
    result.sort(
      (a, b) =>
        new Date(a.startsAt) - new Date(b.startsAt) ||
        compareEventsByTitleAndId(a, b),
    );
  }

  if (filters.sortBy === "price") {
    result.sort(
      (a, b) =>
        Math.min(...a.tiers.map((tier) => tier.priceCents)) -
          Math.min(...b.tiers.map((tier) => tier.priceCents)) ||
        compareEventsByTitleAndId(a, b),
    );
  }

  if (filters.sortBy === "availability") {
    result.sort(
      (a, b) =>
        getAvailableSeats(b) - getAvailableSeats(a) ||
        compareEventsByTitleAndId(a, b),
    );
  }

  return { events: result };
}

export async function getEvent(eventId) {
  await delay();

  const event = events.find((item) => item.id === eventId);

  if (!event) {
    return null;
  }

  for (const tier of event.tiers) {
    tier.seatsLeft = tier.capacity - tier.sold;
  }

  return event;
}

export async function createBooking(eventId, tierId, quantity, customerName) {
  await delay();

  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new Error("Quantity must be between 1 and 10.");
  }

  if (!customerName?.trim()) {
    throw new Error("Customer name is required.");
  }

  const event = events.find((item) => item.id === eventId);

  if (!event || event.status !== "published") {
    throw new Error("Event not found.");
  }

  const tier = event.tiers.find((item) => item.id === tierId);

  if (!tier) {
    throw new Error("Ticket tier not found.");
  }

  const available = tier.capacity - tier.sold;

  if (quantity > available) {
    throw new Error("Not enough tickets available.");
  }

  tier.sold += quantity;

  const booking = {
    id: crypto.randomUUID(),
    reference: `BK-${Date.now()}`,
    eventId,
    tierId,
    quantity,
    amountCents: tier.priceCents * quantity,
    customerName: customerName.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
    expiresAt: Date.now() + 10 * 60 * 1000,
  };

  bookings.push(booking);

  return { ...booking };
}

export async function getBookingById(bookingId) {
  await delay();

  return bookings.find((booking) => booking.id === bookingId) || null;
}

export async function pay(bookingId, paymentToken = "tok_success") {
  await delay();

  const booking = bookings.find((item) => item.id === bookingId);

  if (!booking) {
    throw new Error("Booking not found.");
  }

  if (booking.status !== "pending") {
    throw new Error("This booking cannot be paid for.");
  }

  if (Date.now() > booking.expiresAt) {
    throw new Error("Your booking has expired.");
  }

  if (paymentToken === "tok_declined") {
    throw new Error("Payment was declined. Please try again.");
  }

  if (paymentToken !== "tok_success") {
    throw new Error("Invalid payment token.");
  }

  booking.status = "paid";
  booking.paidAt = new Date().toISOString();

  return { ...booking };
}

export async function cancelBooking(bookingId) {
  await delay();

  const booking = bookings.find((item) => item.id === bookingId);

  if (!booking) {
    throw new Error("Booking not found.");
  }

  if (booking.status !== "pending") {
    throw new Error("Only pending bookings can be cancelled.");
  }

  const event = events.find((item) => item.id === booking.eventId);
  const tier = event?.tiers.find((item) => item.id === booking.tierId);

  if (tier) {
    tier.sold -= booking.quantity;
  }

  booking.status = "cancelled";

  return { ...booking };
}

export function getAvailableSeats(event) {
  return event.tiers.reduce(
    (total, tier) => total + tier.capacity - tier.sold,
    0,
  );
}
