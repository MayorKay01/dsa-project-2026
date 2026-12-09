import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

import { createApp } from "../src/http/app.js";
import { registerRoutes } from "../src/http/routes.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import { createAuthService } from "../src/services/authService.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import {
  signTicketToken,
  verifyTicketToken,
} from "../src/lib/ticketToken.js";
import { createCheckInService } from "../src/services/checkinService.js";
import { signToken } from "../src/lib/token.js";
process.env.JWT_SECRET = "test-only-secret-key-for-build-seven-tests";
process.env.TICKET_SIGNING_SECRET =
  "test-only-ticket-signing-secret-for-api-tests";

async function withServer(options, run) {
  const db =
    options?.repositoryType === "sqlite" ? createDatabase(":memory:") : null;

  const repository = db ? createSqliteRepository(db) : createMemoryRepository();

  const paymentGateway = options?.paymentGateway || createMockPaymentGateway();

  const eventService = createEventService(repository);
  const authService = createAuthService(repository);
  const seatService = createSeatService(repository);
  const waitlistService = createWaitlistService(repository, seatService);
  const bookingService = createBookingService(repository, paymentGateway, {
    waitlistService,
  });
  const checkInService = createCheckInService(repository);

  const app = createApp({
    configureRouter(router) {
      registerRoutes(router, {
        eventService,
        bookingService,
        authService,
        seatService,
        waitlistService,
        checkInService,
      });
    },
  });

  const server = createServer(app);

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    db?.close();
  }
}

async function createPublishedEvent(
  baseUrl,
  capacity = 50,
  startsAt = "2027-06-15T10:00:00.000Z",
) {
  const signupResponse = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test Organizer",
      email: "organizer@example.com",
      password: "password123",
      role: "organizer",
    }),
  });

  assert.equal(signupResponse.status, 201);
  const {
    data: { token },
  } = await signupResponse.json();

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  const eventResponse = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: "JavaScript Conference",
      city: "Lagos",
      venue: "Convention Centre",
      startsAt,
    }),
  });

  assert.equal(eventResponse.status, 201);
  const { data: event } = await eventResponse.json();

  const tierResponse = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Regular",
      priceCents: 500000,
      capacity,
    }),
  });

  assert.equal(tierResponse.status, 201);
  const { data: tier } = await tierResponse.json();

  const publishResponse = await fetch(
    `${baseUrl}/api/events/${event.id}/publish`,
    {
      method: "POST",
      headers,
    },
  );

  assert.equal(publishResponse.status, 200);

  return { event, tier, token };
}

async function signupUser(
  baseUrl,
  role = "attendee",
  email = `${role}@example.com`,
) {
  if (role === "staff") {
    const user = { id: "test-staff-user", email, role };
    return { user, token: signToken(user) };
  }

  const response = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test User",
      email,
      password: "password123",
      role,
    }),
  });

  assert.equal(response.status, 201);

  const { data } = await response.json();
  return data;
}

async function createPaidTicket(baseUrl) {
  const { event, tier } = await createPublishedEvent(
    baseUrl,
    50,
    "2099-06-15T10:00:00.000Z",
  );
  const attendee = await signupUser(
    baseUrl,
    "attendee",
    "ticket-buyer@example.com",
  );
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${attendee.token}`,
  };
  const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
    method: "POST",
    headers,
    body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
  });
  assert.equal(bookingResponse.status, 201);
  const { data: booking } = await bookingResponse.json();

  const paymentResponse = await fetch(
    `${baseUrl}/api/bookings/${booking.reference}/pay`,
    { method: "POST", headers },
  );
  assert.equal(paymentResponse.status, 200);

  const bookingsResponse = await fetch(`${baseUrl}/api/bookings/mine`, {
    headers,
  });
  const { data: bookings } = await bookingsResponse.json();

  return {
    event,
    booking,
    attendee,
    ticketToken: bookings.find(
      (item) => item.reference === booking.reference,
    ).ticketToken,
  };
}

async function checkIn(baseUrl, token, ticketToken, eventId) {
  return fetch(`${baseUrl}/api/checkin`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ticketToken, eventId }),
  });
}

async function createDraftEvent(baseUrl) {
  const { token } = await signupUser(baseUrl, "organizer");

  const response = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      title: "Private Draft Event",
      city: "Lagos",
      venue: "Test Venue",
      startsAt: "2027-06-15T10:00:00.000Z",
    }),
  });

  assert.equal(response.status, 201);

  const { data: event } = await response.json();
  return { event, token };
}

test("organizers and staff cannot access attendee booking routes", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);

    const attendee = await signupUser(
      baseUrl,
      "attendee",
      "booking-owner@example.com",
    );

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attendee.token}`,
      },
      body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
    });

    assert.equal(bookingResponse.status, 201);
    const { data: booking } = await bookingResponse.json();

    for (const role of ["organizer", "staff"]) {
      const user = await signupUser(
        baseUrl,
        role,
        `${role}-booking@example.com`,
      );

      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      };

      const requests = [
        fetch(`${baseUrl}/api/bookings/mine`, { headers }),
        fetch(`${baseUrl}/api/bookings`, {
          method: "POST",
          headers,
          body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
        }),
        fetch(`${baseUrl}/api/bookings/${booking.reference}/pay`, {
          method: "POST",
          headers,
        }),
        fetch(`${baseUrl}/api/bookings/${booking.reference}/cancel`, {
          method: "POST",
          headers,
        }),
      ];

      const responses = await Promise.all(requests);

      for (const response of responses) {
        assert.equal(response.status, 403, `${role} should be blocked`);
      }
    }
  });
});
test("organizer can view their own draft event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, token } = await createDraftEvent(baseUrl);

    const response = await fetch(`${baseUrl}/api/events/${event.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.status, "draft");
  });
});

test("another organizer cannot view a draft event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event } = await createDraftEvent(baseUrl);
    const otherOrganizer = await signupUser(
      baseUrl,
      "organizer",
      "other-organizer@example.com",
    );

    const response = await fetch(`${baseUrl}/api/events/${event.id}`, {
      headers: {
        Authorization: `Bearer ${otherOrganizer.token}`,
      },
    });

    assert.equal(response.status, 404);
  });
});

test("attendee cannot view a draft event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event } = await createDraftEvent(baseUrl);
    const attendee = await signupUser(baseUrl);

    const response = await fetch(`${baseUrl}/api/events/${event.id}`, {
      headers: {
        Authorization: `Bearer ${attendee.token}`,
      },
    });

    assert.equal(response.status, 404);
  });
});

test("unauthenticated visitor cannot view a draft event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event } = await createDraftEvent(baseUrl);

    const response = await fetch(`${baseUrl}/api/events/${event.id}`);

    assert.equal(response.status, 404);
  });
});
test("signup creates a user without exposing the password hash", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "New Attendee",
        email: "newattendee@example.com",
        password: "password123",
      }),
    });

    assert.equal(response.status, 201);

    const { data } = await response.json();

    assert.equal(data.user.email, "newattendee@example.com");
    assert.equal(data.user.role, "attendee");
    assert.ok(data.user.id);
    assert.ok(data.token);
    assert.equal("password" in data.user, false);
    assert.equal("passwordHash" in data.user, false);
  });
});
test("login accepts valid credentials and returns a token", async () => {
  await withServer({}, async (baseUrl) => {
    await signupUser(baseUrl);

    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "attendee@example.com",
        password: "password123",
      }),
    });

    assert.equal(response.status, 200);

    const { data } = await response.json();

    assert.equal(data.user.email, "attendee@example.com");
    assert.ok(data.token);
  });
});
test("login uses the same error for unknown email and wrong password", async () => {
  await withServer({}, async (baseUrl) => {
    await signupUser(baseUrl);

    const attempts = [
      {
        email: "attendee@example.com",
        password: "wrongpassword",
      },
      {
        email: "unknown@example.com",
        password: "password123",
      },
    ];

    const results = [];

    for (const credentials of attempts) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      });

      results.push({
        status: response.status,
        body: await response.json(),
      });
    }

    assert.equal(results[0].status, 401);
    assert.equal(results[1].status, 401);
    assert.equal(results[0].body.error.code, "INVALID_CREDENTIALS");
    assert.equal(results[1].body.error.code, "INVALID_CREDENTIALS");
  });
});
test("rejects invalid and expired authentication tokens", async () => {
  await withServer({}, async (baseUrl) => {
    const invalidResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: "Bearer invalid.token.value" },
    });

    assert.equal(invalidResponse.status, 401);

    const expiredPayload = Buffer.from(
      JSON.stringify({
        sub: "user-123",
        email: "test@example.com",
        role: "attendee",
        iat: 1,
        exp: 1,
      }),
    ).toString("base64url");

    const expiredHeader = Buffer.from(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
    ).toString("base64url");

    const expiredToken = `${expiredHeader}.${expiredPayload}.invalid`;

    const expiredResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });

    assert.equal(expiredResponse.status, 401);
  });
});
test("prevents an attendee from creating an event", async () => {
  await withServer({}, async (baseUrl) => {
    const attendee = await signupUser(baseUrl);

    const response = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attendee.token}`,
      },
      body: JSON.stringify({
        title: "Attendee Event",
        city: "Lagos",
        startsAt: "2027-06-15T10:00:00.000Z",
      }),
    });

    assert.equal(response.status, 403);
  });
});
test("prevents an organizer from modifying another organizer's event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event } = await createPublishedEvent(baseUrl);

    const secondOrganizerResponse = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Second Organizer",
        email: "second-organizer@example.com",
        password: "password123",
        role: "organizer",
      }),
    });

    assert.equal(secondOrganizerResponse.status, 201);

    const { data } = await secondOrganizerResponse.json();

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.token}`,
    };

    const tierResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "VIP",
          priceCents: 1000000,
          capacity: 20,
        }),
      },
    );

    assert.equal(tierResponse.status, 403);

    const publishResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      {
        method: "POST",
        headers,
      },
    );

    assert.equal(publishResponse.status, 403);

    const unpublishResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/unpublish`,
      {
        method: "POST",
        headers,
      },
    );

    assert.equal(unpublishResponse.status, 403);
  });
});
test("creates, publishes and retrieves an event through the API", async () => {
  await withServer({}, async (baseUrl) => {
    const { event } = await createPublishedEvent(baseUrl);

    const response = await fetch(`${baseUrl}/api/events/${event.id}`);

    assert.equal(response.status, 200);

    const { data } = await response.json();
    assert.equal(data.title, "JavaScript Conference");
    assert.equal(data.status, "published");
  });
});

test("lists published events through the API", async () => {
  await withServer({}, async (baseUrl) => {
    await createPublishedEvent(baseUrl);

    const response = await fetch(`${baseUrl}/api/events`);

    assert.equal(response.status, 200);

    const { data } = await response.json();
    assert.equal(data.length, 1);
  });
});

test("attendees can only see their own bookings", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendeeA = await signupUser(baseUrl);
    const attendeeBResponse = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Second Attendee",
        email: "second-attendee@example.com",
        password: "password123",
      }),
    });

    assert.equal(attendeeBResponse.status, 201);
    const { data: attendeeB } = await attendeeBResponse.json();

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attendeeA.token}`,
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    assert.equal(bookingResponse.status, 201);

    const { data: booking } = await bookingResponse.json();

    const ownerBookingResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: { Authorization: `Bearer ${attendeeA.token}` },
      },
    );

    assert.equal(ownerBookingResponse.status, 200);

    const { data: ownerBooking } = await ownerBookingResponse.json();
    assert.equal(ownerBooking.reference, booking.reference);

    const otherAttendeeResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: { Authorization: `Bearer ${attendeeB.token}` },
      },
    );

    assert.equal(otherAttendeeResponse.status, 404);

    const { error } = await otherAttendeeResponse.json();
    assert.equal(error.code, "NOT_FOUND");

    const attendeeAResponse = await fetch(`${baseUrl}/api/bookings/mine`, {
      headers: { Authorization: `Bearer ${attendeeA.token}` },
    });

    const attendeeBBookingsResponse = await fetch(
      `${baseUrl}/api/bookings/mine`,
      {
        headers: { Authorization: `Bearer ${attendeeB.token}` },
      },
    );

    assert.equal(attendeeAResponse.status, 200);
    assert.equal(attendeeBBookingsResponse.status, 200);

    const { data: attendeeABookings } = await attendeeAResponse.json();
    const { data: attendeeBBookings } = await attendeeBBookingsResponse.json();

    assert.equal(attendeeABookings.length, 1);
    assert.equal(attendeeBBookings.length, 0);
  });
});

test("ticket tokens are returned only for the owner's paid bookings", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const otherAttendee = await signupUser(
      baseUrl,
      "attendee",
      "other-attendee@example.com",
    );
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
    });
    assert.equal(bookingResponse.status, 201);
    const { data: booking } = await bookingResponse.json();

    const pendingResponse = await fetch(`${baseUrl}/api/bookings/mine`, {
      headers,
    });
    const { data: pendingBookings } = await pendingResponse.json();
    assert.equal(pendingBookings[0].status, "pending");
    assert.equal("ticketToken" in pendingBookings[0], false);

    const paymentResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      { method: "POST", headers },
    );
    assert.equal(paymentResponse.status, 200);

    const paidResponse = await fetch(`${baseUrl}/api/bookings/mine`, {
      headers,
    });
    const { data: paidBookings } = await paidResponse.json();
    const ticketToken = paidBookings[0].ticketToken;
    assert.equal(paidBookings[0].status, "paid");
    assert.equal(typeof ticketToken, "string");
    assert.equal(
      verifyTicketToken(ticketToken).reference,
      booking.reference,
    );

    const otherBookingsResponse = await fetch(
      `${baseUrl}/api/bookings/mine`,
      {
        headers: {
          Authorization: `Bearer ${otherAttendee.token}`,
        },
      },
    );
    const { data: otherBookings } = await otherBookingsResponse.json();
    assert.deepEqual(otherBookings, []);

    const cancellationResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      { method: "POST", headers },
    );
    assert.equal(cancellationResponse.status, 200);

    const cancelledResponse = await fetch(`${baseUrl}/api/bookings/mine`, {
      headers,
    });
    const { data: cancelledBookings } = await cancelledResponse.json();
    assert.equal(cancelledBookings[0].status, "cancelled");
    assert.equal("ticketToken" in cancelledBookings[0], false);
  });
});

test("creates a booking and successfully pays for it", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2,
      }),
    });

    assert.equal(bookingResponse.status, 201);

    const { data: booking } = await bookingResponse.json();
    assert.equal(booking.status, "pending");
    assert.equal(booking.totalCents, 1000000);

    const paymentResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers,
      },
    );

    assert.equal(paymentResponse.status, 200);

    const { data: result } = await paymentResponse.json();
    assert.equal(result.payment.success, true);
    assert.equal(result.booking.status, "paid");
  });
});

test("prevents a booking from being paid for twice", async () => {
  let chargeCount = 0;

  const paymentGateway = {
    async charge({ amountCents, bookingId }) {
      chargeCount++;

      return {
        success: true,
        status: "successful",
        reference: `MOCK-${bookingId}`,
        amountCents,
      };
    },
  };

  await withServer({ paymentGateway }, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();

    const url = `${baseUrl}/api/bookings/${booking.reference}/pay`;

    const firstPayment = await fetch(url, {
      method: "POST",
      headers,
    });

    assert.equal(firstPayment.status, 200);

    const secondPayment = await fetch(url, {
      method: "POST",
      headers,
    });

    assert.equal(secondPayment.status, 409);
    assert.equal(chargeCount, 1);
  });
});

test("a user cannot pay for another user's booking", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const owner = await signupUser(baseUrl);
    const anotherUser = await signupUser(
      baseUrl,
      "attendee",
      "another-attendee@example.com",
    );

    const ownerHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${owner.token}`,
    };

    const anotherUserHeaders = {
      Authorization: `Bearer ${anotherUser.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();

    const response = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: anotherUserHeaders,
      },
    );

    assert.equal(response.status, 404);
  });

  test("a user cannot cancel another user's booking", async () => {
    await withServer({}, async (baseUrl) => {
      const { tier } = await createPublishedEvent(baseUrl);
      const owner = await signupUser(baseUrl);
      const anotherUser = await signupUser(
        baseUrl,
        "attendee",
        "another-canceller@example.com",
      );

      const ownerHeaders = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${owner.token}`,
      };

      const anotherUserHeaders = {
        Authorization: `Bearer ${anotherUser.token}`,
      };

      const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
        method: "POST",
        headers: ownerHeaders,
        body: JSON.stringify({
          tierId: tier.id,
          quantity: 1,
        }),
      });

      const { data: booking } = await bookingResponse.json();

      const response = await fetch(
        `${baseUrl}/api/bookings/${booking.reference}/cancel`,
        {
          method: "POST",
          headers: anotherUserHeaders,
        },
      );

      assert.equal(response.status, 404);

      const ownerBookings = await fetch(`${baseUrl}/api/bookings/mine`, {
        headers: ownerHeaders,
      });

      const { data: bookings } = await ownerBookings.json();

      assert.equal(bookings[0].status, "pending");
    });
  });
});
test("a declined payment leaves the booking pending and allows a retry", async () => {
  let chargeCount = 0;

  const paymentGateway = {
    async charge({ amountCents, bookingId }) {
      chargeCount++;

      if (chargeCount === 1) {
        return {
          success: false,
          status: "declined",
          amountCents,
        };
      }

      return {
        success: true,
        status: "successful",
        reference: `MOCK-${bookingId}`,
        amountCents,
      };
    },
  };

  await withServer({ paymentGateway }, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();
    const url = `${baseUrl}/api/bookings/${booking.reference}/pay`;

    const firstAttempt = await fetch(url, {
      method: "POST",
      headers,
    });

    assert.equal(firstAttempt.status, 402);

    const declinedResult = await firstAttempt.json();
    assert.equal(declinedResult.error.code, "PAYMENT_DECLINED");

    const secondAttempt = await fetch(url, {
      method: "POST",
      headers,
    });

    assert.equal(secondAttempt.status, 200);
    assert.equal(chargeCount, 2);
  });
});

test("requires authentication when creating a booking", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);

    const response = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    assert.equal(response.status, 401);
  });
});

test("cancels an unpaid booking through the API", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();

    const response = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      { method: "POST", headers },
    );

    assert.equal(response.status, 200);

    const { data } = await response.json();
    assert.equal(data.status, "cancelled");
  });
});

test("prevents payment for a cancelled booking", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();

    const cancelResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      { method: "POST", headers },
    );

    assert.equal(cancelResponse.status, 200);

    const paymentResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      { method: "POST", headers },
    );

    assert.equal(paymentResponse.status, 409);

    const result = await paymentResponse.json();
    assert.equal(result.error.code, "INVALID_TRANSITION");
  });
});

test("attendees can join a sold-out waitlist through the API", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl, 1);
    const attendee = await signupUser(
      baseUrl,
      "attendee",
      "waitlist-attendee@example.com",
    );
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attendee.token}`,
    };

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
    });

    assert.equal(bookingResponse.status, 201);

    const response = await fetch(`${baseUrl}/api/waitlist`, {
      method: "POST",
      headers,
      body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
    });

    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.equal(data.status, "waiting");
    assert.equal(data.position, 1);
  });
});

test("organizer sees only their own events", async () => {
  await withServer({}, async (baseUrl) => {
    const organizerA = await createPublishedEvent(baseUrl);

    const signupB = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Second Organizer",
        email: "organizer-b@example.com",
        password: "password123",
        role: "organizer",
      }),
    });

    assert.equal(signupB.status, 201);

    const {
      data: { token: tokenB },
    } = await signupB.json();

    const eventBResponse = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({
        title: "Second Organizer Event",
        city: "Abuja",
        venue: "City Centre",
        startsAt: "2027-07-20T10:00:00.000Z",
      }),
    });

    assert.equal(eventBResponse.status, 201);

    const { data: eventB } = await eventBResponse.json();

    const responseA = await fetch(`${baseUrl}/api/organizer/events`, {
      headers: {
        Authorization: `Bearer ${organizerA.token}`,
      },
    });

    assert.equal(responseA.status, 200);

    const { data: eventsA } = await responseA.json();

    assert.ok(eventsA.some((event) => event.id === organizerA.event.id));
    assert.ok(!eventsA.some((event) => event.id === eventB.id));
  });
});

test("organizer events endpoint rejects attendees and unauthenticated users", async () => {
  await withServer({}, async (baseUrl) => {
    const attendee = await signupUser(baseUrl, "attendee");

    const attendeeResponse = await fetch(`${baseUrl}/api/organizer/events`, {
      headers: {
        Authorization: `Bearer ${attendee.token}`,
      },
    });

    assert.equal(attendeeResponse.status, 403);

    const unauthenticatedResponse = await fetch(
      `${baseUrl}/api/organizer/events`,
    );

    assert.equal(unauthenticatedResponse.status, 401);
  });
});

test("SQLite: authentication and organizer event ownership work", async () => {
  await withServer({ repositoryType: "sqlite" }, async (baseUrl) => {
    const organizer = await createPublishedEvent(baseUrl);

    const organizerResponse = await fetch(`${baseUrl}/api/organizer/events`, {
      headers: {
        Authorization: `Bearer ${organizer.token}`,
      },
    });

    assert.equal(organizerResponse.status, 200);

    const { data: events } = await organizerResponse.json();

    assert.ok(events.some((event) => event.id === organizer.event.id));

    const attendee = await signupUser(
      baseUrl,
      "attendee",
      "sqlite-attendee@example.com",
    );

    const attendeeResponse = await fetch(`${baseUrl}/api/organizer/events`, {
      headers: {
        Authorization: `Bearer ${attendee.token}`,
      },
    });

    assert.equal(attendeeResponse.status, 403);
  });
});

test("signup rejects invalid email addresses", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: "not-an-email",
        password: "password123",
        role: "attendee",
      }),
    });

    assert.equal(response.status, 400);

    const result = await response.json();
    assert.equal(result.error.code, "VALIDATION");
  });
});

test("signup rejects passwords shorter than eight characters", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: "short@example.com",
        password: "short",
        role: "attendee",
      }),
    });

    assert.equal(response.status, 400);

    const result = await response.json();
    assert.equal(result.error.code, "VALIDATION");
  });
});

test("signup rejects unknown account roles", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: "unknown@example.com",
        password: "password123",
        role: "administrator",
      }),
    });

    assert.equal(response.status, 400);

    const result = await response.json();
    assert.equal(result.error.code, "VALIDATION");
  });
});

test("signup does not allow callers to assign themselves the staff role", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: "self-assigned-staff@example.com",
        password: "password123",
        role: "staff",
      }),
    });

    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "VALIDATION");
  });
});

test("there is no public staff provisioning endpoint", async () => {
  await withServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/provision-staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Public Staff",
        email: "public-staff@example.com",
        password: "password123",
      }),
    });

    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, "NOT_FOUND");
  });
});

test("signup rejects duplicate emails regardless of letter casing", async () => {
  await withServer({}, async (baseUrl) => {
    await signupUser(baseUrl, "attendee", "Mayowa@example.com");

    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Another User",
        email: "MAYOWA@EXAMPLE.COM",
        password: "password123",
        role: "attendee",
      }),
    });

    assert.equal(response.status, 409);

    const result = await response.json();
    assert.equal(result.error.code, "EMAIL_TAKEN");
  });
});

test("check-in rejects forged and malformed ticket tokens", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, ticketToken } = await createPaidTicket(baseUrl);
    const staff = await signupUser(baseUrl, "staff");
    const [header, payload, signature] = ticketToken.split(".");
    const forgedSignature = `${
      signature[0] === "A" ? "B" : "A"
    }${signature.slice(1)}`;

    for (const token of [
      `${header}.${payload}.${forgedSignature}`,
      "not.a.ticket",
    ]) {
      const response = await checkIn(baseUrl, staff.token, token, event.id);
      const result = await response.json();

      assert.equal(response.status, 400);
      assert.equal(result.error.code, "INVALID_TICKET");
    }
  });
});

test("check-in rejects unpaid bookings", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, tier } = await createPublishedEvent(baseUrl);
    const attendee = await signupUser(baseUrl);
    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attendee.token}`,
      },
      body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
    });
    const { data: booking } = await bookingResponse.json();
    const staff = await signupUser(baseUrl, "staff");
    const response = await checkIn(
      baseUrl,
      staff.token,
      signTicketToken(booking.reference),
      event.id,
    );

    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "TICKET_NOT_ELIGIBLE");
  });
});

test("check-in rejects cancelled and refunded bookings", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, booking, attendee, ticketToken } =
      await createPaidTicket(baseUrl);
    const staff = await signupUser(baseUrl, "staff");
    const cancelResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${attendee.token}`,
        },
      },
    );
    assert.equal(cancelResponse.status, 200);
    const { data: cancelledBooking } = await cancelResponse.json();
    assert.equal(cancelledBooking.refundStatus, "succeeded");

    const response = await checkIn(
      baseUrl,
      staff.token,
      ticketToken,
      event.id,
    );

    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "TICKET_NOT_ELIGIBLE");
  });
});

test("check-in requires staff and rejects tickets for another event", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, ticketToken, attendee } = await createPaidTicket(baseUrl);
    const attendeeResponse = await checkIn(
      baseUrl,
      attendee.token,
      ticketToken,
      event.id,
    );

    assert.equal(attendeeResponse.status, 403);
    assert.equal((await attendeeResponse.json()).error.code, "FORBIDDEN");

    const staff = await signupUser(baseUrl, "staff");
    const wrongEventResponse = await checkIn(
      baseUrl,
      staff.token,
      ticketToken,
      "different-event",
    );

    assert.equal(wrongEventResponse.status, 409);
    assert.equal(
      (await wrongEventResponse.json()).error.code,
      "WRONG_EVENT",
    );
  });
});

test("check-in reports the original time for duplicate scans", async () => {
  await withServer({}, async (baseUrl) => {
    const { event, ticketToken } = await createPaidTicket(baseUrl);
    const staff = await signupUser(baseUrl, "staff");
    const firstResponse = await checkIn(
      baseUrl,
      staff.token,
      ticketToken,
      event.id,
    );
    const { data: firstResult } = await firstResponse.json();

    assert.equal(firstResponse.status, 200);

    const duplicateResponse = await checkIn(
      baseUrl,
      staff.token,
      ticketToken,
      event.id,
    );
    const duplicateResult = await duplicateResponse.json();

    assert.equal(duplicateResponse.status, 409);
    assert.equal(duplicateResult.error.code, "ALREADY_CHECKED_IN");
    assert.equal(
      duplicateResult.error.checkedInAt,
      firstResult.checkedInAt,
    );
  });
});

test("simultaneous SQLite check-ins allow exactly one scan", async () => {
  await withServer({ repositoryType: "sqlite" }, async (baseUrl) => {
    const { event, ticketToken } = await createPaidTicket(baseUrl);
    const staff = await signupUser(baseUrl, "staff");
    const responses = await Promise.all([
      checkIn(baseUrl, staff.token, ticketToken, event.id),
      checkIn(baseUrl, staff.token, ticketToken, event.id),
    ]);
    const results = await Promise.all(
      responses.map((response) => response.json()),
    );
    const successful = responses.filter((response) => response.status === 200);
    const duplicates = responses.filter((response) => response.status === 409);

    assert.equal(successful.length, 1);
    assert.equal(duplicates.length, 1);
    assert.equal(
      results.find((result) => result.error).error.code,
      "ALREADY_CHECKED_IN",
    );
    assert.equal(
      results.find((result) => result.data).data.checkedInAt,
      results.find((result) => result.error).error.checkedInAt,
    );
  });
});
