import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  listEvents,
  getEvent,
  getBookingById,
  createBooking,
  pay,
  cancelBooking,
  getAvailableSeats,
  signup,
  login,
  getCurrentUser,
  checkInTicket,
} from "../public/js/api.js";

let fetchCalls;
let responseData;
let responseOk;
let responseError;

function mockResponse(data, options = {}) {
  responseData = data;
  responseOk = options.ok ?? true;
  responseError = options.error ?? null;
}

beforeEach(() => {
  fetchCalls = [];
  responseData = [];
  responseOk = true;
  responseError = null;

  globalThis.localStorage = {
    values: new Map([
      ["event_ticketing_token", "test-token"],
      ["event_ticketing_user", JSON.stringify({ id: "user-1" })],
    ]),
    getItem(key) {
      return this.values.get(key) ?? null;
    },
    setItem(key, value) {
      this.values.set(key, String(value));
    },
    removeItem(key) {
      this.values.delete(key);
    },
  };

  globalThis.fetch = async (url, options = {}) => {
    fetchCalls.push({ url, options });

    return {
      ok: responseOk,
      status: responseOk ? 200 : 400,
      async json() {
        if (responseError) {
          return { error: { message: responseError } };
        }

        return { data: responseData };
      },
    };
  };
});

describe("Frontend event API", () => {
  it("requests the events list", async () => {
    mockResponse([{ id: "event-001" }]);

    const result = await listEvents();

    assert.equal(result.events.length, 1);
    assert.equal(fetchCalls[0].url, "/api/events");
  });

  it("sends event search and filter parameters", async () => {
    await listEvents({
      search: "Lagos Tech",
      city: "Lagos",
      fromDate: "2027-07-01",
      toDate: "2027-07-31",
      maxPrice: 150000,
      onlyAvailable: true,
      sortBy: "price",
    });

    const url = new URL(fetchCalls[0].url, "http://localhost");

    assert.equal(url.searchParams.get("q"), "Lagos Tech");
    assert.equal(url.searchParams.get("city"), "Lagos");
    assert.equal(url.searchParams.get("from"), "2027-07-01");
    assert.equal(url.searchParams.get("to"), "2027-07-31");
    assert.equal(url.searchParams.get("maxPriceCents"), "150000");
    assert.equal(url.searchParams.get("onlyAvailable"), "true");
    assert.equal(url.searchParams.get("sortBy"), "price");
  });

  it("rejects an invalid sort option", async () => {
    await assert.rejects(
      listEvents({ sortBy: "random" }),
      /Invalid sort option/,
    );

    assert.equal(fetchCalls.length, 0);
  });

  it("rejects an invalid date", async () => {
    await assert.rejects(
      listEvents({ fromDate: "not-a-date" }),
      /valid date/,
    );

    assert.equal(fetchCalls.length, 0);
  });

  it("rejects a negative maximum price", async () => {
    await assert.rejects(
      listEvents({ maxPrice: -100 }),
      /non-negative whole number/,
    );

    assert.equal(fetchCalls.length, 0);
  });

  it("rejects a fractional maximum price", async () => {
    await assert.rejects(
      listEvents({ maxPrice: 100.5 }),
      /non-negative whole number/,
    );

    assert.equal(fetchCalls.length, 0);
  });

  it("requests an individual event", async () => {
    mockResponse({ id: "event-001" });

    const result = await getEvent("event-001");

    assert.equal(result.id, "event-001");
    assert.equal(fetchCalls[0].url, "/api/events/event-001");
  });
});

describe("Frontend authentication API", () => {
  it("sends signup details to the API", async () => {
    mockResponse({ token: "new-token", user: { id: "user-1" } });

    await signup("Mayowa", "mayowa@example.com", "password123", "attendee");

    assert.equal(fetchCalls[0].url, "/api/auth/signup");
    assert.equal(fetchCalls[0].options.method, "POST");

    assert.deepEqual(
      JSON.parse(fetchCalls[0].options.body),
      {
        name: "Mayowa",
        email: "mayowa@example.com",
        password: "password123",
        role: "attendee",
      },
    );
  });

  it("sends login credentials to the API", async () => {
    mockResponse({ token: "new-token", user: { id: "user-1" } });

    await login("mayowa@example.com", "password123");

    assert.equal(fetchCalls[0].url, "/api/auth/login");

    assert.deepEqual(
      JSON.parse(fetchCalls[0].options.body),
      {
        email: "mayowa@example.com",
        password: "password123",
      },
    );
  });

  it("requests the current user with a bearer token", async () => {
    mockResponse({ id: "user-1", role: "attendee" });

    const user = await getCurrentUser();

    assert.equal(user.id, "user-1");
    assert.equal(
      fetchCalls[0].options.headers.Authorization,
      "Bearer test-token",
    );
  });

  it("sends an authenticated check-in request", async () => {
    mockResponse({
      reference: "ABCD2345",
      eventId: "event-001",
      checkedInAt: 123,
    });

    const result = await checkInTicket("signed-ticket-token", "event-001");

    assert.deepEqual(result, {
      reference: "ABCD2345",
      eventId: "event-001",
      checkedInAt: 123,
    });
    assert.equal(fetchCalls[0].url, "/api/checkin");
    assert.equal(fetchCalls[0].options.method, "POST");
    assert.equal(
      fetchCalls[0].options.headers.Authorization,
      "Bearer test-token",
    );
    assert.deepEqual(JSON.parse(fetchCalls[0].options.body), {
      ticketToken: "signed-ticket-token",
      eventId: "event-001",
    });
  });

  it("rejects authenticated requests without a token", async () => {
    localStorage.removeItem("event_ticketing_token");

    await assert.rejects(
      getCurrentUser(),
      /Please log in to continue/,
    );

    assert.equal(fetchCalls.length, 0);
  });
});

describe("Frontend booking API", () => {
  it("creates a booking using the authenticated API", async () => {
    mockResponse({ id: "booking-1", status: "pending" });

    const booking = await createBooking("event-001", "tier-001", 2);

    assert.equal(booking.status, "pending");
    assert.equal(fetchCalls[0].url, "/api/bookings");
    assert.equal(fetchCalls[0].options.method, "POST");
    assert.equal(
      fetchCalls[0].options.headers.Authorization,
      "Bearer test-token",
    );

    assert.deepEqual(
      JSON.parse(fetchCalls[0].options.body),
      { tierId: "tier-001", quantity: 2 },
    );
  });

  it("gets the current user's bookings", async () => {
    mockResponse([
      { id: "booking-1", reference: "REF-001" },
      { id: "booking-2", reference: "REF-002" },
    ]);

    const booking = await getBookingById("REF-002");

    assert.equal(booking.id, "booking-2");
    assert.equal(fetchCalls[0].url, "/api/bookings/mine");
  });

  it("returns null when a booking is not in the user's list", async () => {
    mockResponse([]);

    assert.equal(await getBookingById("missing"), null);
  });

  it("pays for a booking using its reference", async () => {
    mockResponse({ booking: { reference: "REF-001", status: "paid" } });

    const booking = await pay("REF-001");

    assert.equal(booking.status, "paid");
    assert.equal(
      fetchCalls[0].url,
      "/api/bookings/REF-001/pay",
    );
    assert.equal(fetchCalls[0].options.method, "POST");
  });

  it("cancels a booking using its reference", async () => {
    mockResponse({ reference: "REF-001", status: "cancelled" });

    const booking = await cancelBooking("REF-001");

    assert.equal(booking.status, "cancelled");
    assert.equal(
      fetchCalls[0].url,
      "/api/bookings/REF-001/cancel",
    );
    assert.equal(fetchCalls[0].options.method, "POST");
  });

  it("displays API errors to the caller", async () => {
    mockResponse(null, {
      ok: false,
      error: "Payment was declined",
    });

    await assert.rejects(pay("REF-001"), /Payment was declined/);
  });

  it("calculates available seats", () => {
    const event = {
      tiers: [
        { capacity: 50, sold: 20 },
        { capacity: 30, sold: 10 },
      ],
    };

    assert.equal(getAvailableSeats(event), 50);
  });
});
