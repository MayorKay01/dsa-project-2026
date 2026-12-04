import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { createApp } from "../src/http/app.js";
import { registerRoutes } from "../src/http/routes.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";

async function withServer(options, run) {
  const repository = createMemoryRepository();
  const paymentGateway = options?.paymentGateway || createMockPaymentGateway();

  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, paymentGateway);

  const app = createApp({
    configureRouter(router) {
      registerRoutes(router, {
        eventService,
        bookingService,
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
  }
}

async function createPublishedEvent(baseUrl) {
  const eventResponse = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "JavaScript Conference",
      city: "Lagos",
      venue: "Convention Centre",
      startsAt: "2027-06-15T10:00:00.000Z",
    }),
  });

  assert.equal(eventResponse.status, 201);
  const { data: event } = await eventResponse.json();

  const tierResponse = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Regular",
      priceCents: 500000,
      capacity: 50,
    }),
  });

  assert.equal(tierResponse.status, 201);
  const { data: tier } = await tierResponse.json();

  const publishResponse = await fetch(
    `${baseUrl}/api/events/${event.id}/publish`,
    { method: "POST" },
  );

  assert.equal(publishResponse.status, 200);

  return { event, tier };
}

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

test("creates a booking and successfully pays for it", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "user-123",
      },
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
        headers: { "x-user-id": "user-123" },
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

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "user-123",
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();

    const url = `${baseUrl}/api/bookings/${booking.reference}/pay`;
    const headers = { "x-user-id": "user-123" };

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

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "owner",
      },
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
        headers: { "x-user-id": "another-user" },
      },
    );

    assert.equal(response.status, 403);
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

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "user-123",
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();
    const url = `${baseUrl}/api/bookings/${booking.reference}/pay`;
    const headers = { "x-user-id": "user-123" };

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

test("requires a user ID when creating a booking", async () => {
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

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "user-123",
      },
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
        headers: { "x-user-id": "user-123" },
      },
    );

    assert.equal(response.status, 200);

    const { data } = await response.json();
    assert.equal(data.status, "cancelled");
  });
});

test("prevents payment for a cancelled booking", async () => {
  await withServer({}, async (baseUrl) => {
    const { tier } = await createPublishedEvent(baseUrl);

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "user-123",
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1,
      }),
    });

    const { data: booking } = await bookingResponse.json();
    const headers = { "x-user-id": "user-123" };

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
