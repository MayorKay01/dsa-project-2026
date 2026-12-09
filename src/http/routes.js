import { requireUser, requireRole } from "./guards.js";

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(data));
}

function handleError(error, response) {
  const statusCode =
    error.statusCode ||
    {
      VALIDATION: 400,
      BAD_JSON: 400,
      NOT_FOUND: 404,
      FORBIDDEN: 403,
      SOLD_OUT: 409,
      INVALID_STATE: 409,
      INVALID_TRANSITION: 409,
      PAYMENT_DECLINED: 402,
      EMAIL_TAKEN: 409,
      INVALID_CREDENTIALS: 401,
      UNAUTHENTICATED: 401,
      NOT_SOLD_OUT: 409,
      ALREADY_ON_WAITLIST: 409,
      OFFER_EXPIRED: 409,
      TIER_NOT_FOUND: 404,
      BOOKING_EXPIRED: 409,
      EVENT_STARTED: 409,
      ALREADY_CANCELLED: 409,
      INVALID_TICKET: 400,
      TICKET_NOT_ELIGIBLE: 409,
      WRONG_EVENT: 409,
      ALREADY_CHECKED_IN: 409,
    }[error.code] ||
    500;

  const errorResponse = {
    code: error.code || "INTERNAL_SERVER_ERROR",
    message:
      statusCode === 500
        ? "An unexpected server error occurred"
        : error.message,
  };

  if (Number.isSafeInteger(error.details?.checkedInAt)) {
    errorResponse.checkedInAt = error.details.checkedInAt;
  }

  sendJson(response, statusCode, {
    error: errorResponse,
  });
}

function route(handler) {
  return async (request, response) => {
    try {
      await handler(request, response);
    } catch (error) {
      handleError(error, response);
    }
  };
}

export function registerRoutes(
  router,
  {
    eventService,
    bookingService,
    authService,
    waitlistService,
    checkInService,
  },
) {
  router.post(
    "/api/auth/signup",
    route(async (request, response) => {
      const result = await authService.signup(request.body);
      sendJson(response, 201, { data: result });
    }),
  );

  router.post(
    "/api/auth/login",
    route(async (request, response) => {
      const result = await authService.login(request.body);
      sendJson(response, 200, { data: result });
    }),
  );

  router.get(
    "/api/auth/me",
    route(async (request, response) => {
      const user = requireUser(request);
      const currentUser = await authService.getCurrentUser(user.id);
      sendJson(response, 200, { data: currentUser });
    }),
  );

  router.get(
    "/api/organizer/events",
    route(async (request, response) => {
      const user = requireRole(request, ["organizer"]);
      const events = await eventService.listOrganizerEvents(user.id);

      sendJson(response, 200, { data: events });
    }),
  );

  router.post(
    "/api/events",
    route(async (request, response) => {
      const user = requireRole(request, ["organizer"]);

      const event = await eventService.createEvent(request.body, user.id);

      sendJson(response, 201, { data: event });
    }),
  );

  router.get(
    "/api/events",
    route(async (request, response) => {
      const params = new URL(request.url, "http://localhost").searchParams;

      const maxPriceValue = params.get("maxPriceCents");
      const onlyAvailableValue = params.get("onlyAvailable");

      if (
        onlyAvailableValue !== null &&
        !["true", "false"].includes(onlyAvailableValue.toLowerCase())
      ) {
        const error = new Error("onlyAvailable must be true or false");
        error.code = "VALIDATION";
        throw error;
      }

      const options = {
        q: params.get("q") ?? undefined,
        city: params.get("city") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        maxPriceCents:
          maxPriceValue === null
            ? undefined
            : maxPriceValue.trim() === ""
              ? NaN
              : Number(maxPriceValue),
        onlyAvailable:
          onlyAvailableValue === null
            ? false
            : onlyAvailableValue.toLowerCase() === "true",
        sortBy: params.get("sortBy") ?? "date",
      };

      const events = await eventService.listEvents(options);
      sendJson(response, 200, { data: events });
    }),
  );

  router.get(
    "/api/events/:id",
    route(async (request, response) => {
      const event = await eventService.getEvent(request.params.id);

      if (!event) {
        const error = new Error("Event not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      if (event.status !== "published") {
        let user = null;

        try {
          user = requireUser(request);
        } catch {
          // Unauthenticated visitors cannot view draft events.
        }

        if (
          !user ||
          user.role !== "organizer" ||
          user.id !== event.organizerId
        ) {
          const error = new Error("Event not found");
          error.code = "NOT_FOUND";
          throw error;
        }
      }

      sendJson(response, 200, { data: event });
    }),
  );
  router.post(
    "/api/events/:id/tiers",
    route(async (request, response) => {
      const user = requireRole(request, ["organizer"]);

      const tier = await eventService.addTier(
        request.params.id,
        request.body,
        user.id,
      );

      sendJson(response, 201, { data: tier });
    }),
  );

  router.post(
    "/api/events/:id/publish",
    route(async (request, response) => {
      const user = requireRole(request, ["organizer"]);

      const event = await eventService.publishEvent(request.params.id, user.id);

      sendJson(response, 200, { data: event });
    }),
  );

  router.post(
    "/api/events/:id/unpublish",
    route(async (request, response) => {
      const user = requireRole(request, ["organizer"]);
      const event = await eventService.unpublishEvent(
        request.params.id,
        user.id,
      );

      sendJson(response, 200, { data: event });
    }),
  );

  router.get(
    "/api/bookings/mine",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);
      const bookings = await bookingService.listMyBookings(user.id);

      sendJson(response, 200, { data: bookings });
    }),
  );

  router.post(
    "/api/checkin",
    route(async (request, response) => {
      requireRole(request, ["staff"]);
      const { ticketToken, eventId } = request.body;
      const result = await checkInService.checkIn(ticketToken, eventId);

      sendJson(response, 200, { data: result });
    }),
  );

  router.get(
    "/api/bookings/:reference",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);

      const booking = await bookingService.getBooking(
        request.params.reference,
        user.id,
      );

      if (!booking) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      sendJson(response, 200, { data: booking });
    }),
  );

  router.post(
    "/api/bookings",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);
      const { tierId, quantity } = request.body;

      const booking = await bookingService.createBooking(
        tierId,
        quantity,
        user.id,
      );

      sendJson(response, 201, { data: booking });
    }),
  );

  router.get(
    "/api/waitlist/mine",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);

      const entries = await waitlistService.listMyEntries(user.id);

      sendJson(response, 200, { data: entries });
    }),
  );

  router.post(
    "/api/waitlist",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);
      const { tierId, quantity } = request.body;

      const entry = await waitlistService.joinWaitlist(
        tierId,
        user.id,
        quantity,
      );

      sendJson(response, 201, { data: entry });
    }),
  );

  router.post(
    "/api/bookings/:reference/pay",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);

      const booking = await bookingService.payForBooking(
        request.params.reference,
        user.id,
      );

      if (!booking) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      sendJson(response, 200, { data: booking });
    }),
  );

  router.post(
    "/api/waitlist/:id/accept",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);

      const booking = await waitlistService.acceptOffer(
        request.params.id,
        user.id,
      );

      sendJson(response, 201, { data: booking });
    }),
  );

  router.post(
    "/api/bookings/:reference/cancel",
    route(async (request, response) => {
      const user = requireRole(request, ["attendee"]);

      const booking = await bookingService.cancelBooking(
        request.params.reference,
        user.id,
      );

      if (!booking) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      sendJson(response, 200, { data: booking });
    }),
  );
}
