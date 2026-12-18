import { clearSession, getToken } from "./session.js";

const validSortOptions = ["date", "price", "availability"];

async function request(path, options = {}, authenticated = false) {
  const headers = {
    "Content-Type": "application/json",
    ...options.headers,
  };

  if (authenticated) {
    const token = getToken();

    if (!token) {
      throw new Error("Please log in to continue.");
    }

    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
    });
  } catch (cause) {
    const error = new Error(
      "Unable to connect. Check your connection and try again.",
      { cause },
    );
    error.code = "NETWORK_ERROR";
    throw error;
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      result.error?.message ||
        result.message ||
        "Something went wrong. Please try again.",
    );

    error.status = response.status;
    error.code = result.error?.code;
    error.checkedInAt = result.error?.checkedInAt;

    throw error;
  }

  return result.data;
}

function validateDate(value, fieldName) {
  if (!value) return;

  if (Number.isNaN(new Date(value).getTime())) {
    throw new Error(`${fieldName} must be a valid date.`);
  }
}

export async function listEvents(filters = {}) {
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

  const params = new URLSearchParams();

  if (filters.search) params.set("q", filters.search);
  if (filters.city) params.set("city", filters.city);
  if (filters.fromDate) params.set("from", filters.fromDate);
  if (filters.toDate) params.set("to", filters.toDate);

  if (filters.maxPrice !== undefined && filters.maxPrice !== "") {
    params.set("maxPriceCents", String(filters.maxPrice));
  }

  if (filters.onlyAvailable) {
    params.set("onlyAvailable", "true");
  }

  if (filters.sortBy) {
    params.set("sortBy", filters.sortBy);
  }

  const query = params.toString();
  const data = await request(`/api/events${query ? `?${query}` : ""}`);

  return { events: data };
}

export async function getEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}`);
}

export async function createBooking(eventId, tierId, quantity) {
  return request(
    "/api/bookings",
    {
      method: "POST",
      body: JSON.stringify({ tierId, quantity }),
    },
    true,
  );
}

export async function listMyBookings() {
  return request("/api/bookings/mine", {}, true);
}

export async function listMyWaitlistEntries() {
  return request("/api/waitlist/mine", {}, true);
}

export async function getBookingById(reference) {
  const bookings = await listMyBookings();

  return (
    bookings.find(
      (booking) => booking.reference === reference || booking.id === reference,
    ) || null
  );
}

export async function pay(reference) {
  const result = await request(
    `/api/bookings/${encodeURIComponent(reference)}/pay`,
    { method: "POST" },
    true,
  );

  return result.booking;
}

export async function cancelBooking(reference) {
  return request(
    `/api/bookings/${encodeURIComponent(reference)}/cancel`,
    { method: "POST" },
    true,
  );
}

export function getAvailableSeats(event) {
  return event.tiers.reduce(
    (total, tier) => total + tier.capacity - tier.sold,
    0,
  );
}

export async function signup(name, email, password, role = "attendee") {
  return request("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ name, email, password, role }),
  });
}

export async function login(email, password) {
  return request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function getCurrentUser() {
  return request("/api/auth/me", {}, true);
}

export function logout() {
  clearSession();
}

export async function checkInTicket(ticketToken, eventId) {
  return request(
    "/api/checkin",
    {
      method: "POST",
      body: JSON.stringify({ ticketToken, eventId }),
    },
    true,
  );
}

export async function listOrganizerEvents() {
  return request("/api/organizer/events", {}, true);
}

export async function createEvent(input) {
  return request(
    "/api/events",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    true,
  );
}

export async function addTicketTier(eventId, input) {
  return request(
    `/api/events/${encodeURIComponent(eventId)}/tiers`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    true,
  );
}

export async function publishEvent(eventId) {
  return request(
    `/api/events/${encodeURIComponent(eventId)}/publish`,
    { method: "POST" },
    true,
  );
}

export async function unpublishEvent(eventId) {
  return request(
    `/api/events/${encodeURIComponent(eventId)}/unpublish`,
    { method: "POST" },
    true,
  );
}

export async function joinWaitlist(tierId, quantity) {
  return request(
    "/api/waitlist",
    {
      method: "POST",
      body: JSON.stringify({ tierId, quantity }),
    },
    true,
  );
}

export async function acceptWaitlistOffer(entryId) {
  return request(
    `/api/waitlist/${encodeURIComponent(entryId)}/accept`,
    {
      method: "POST",
    },
    true,
  );
}
