function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(data));
}

function requireUserId(request) {
  const userId = request.headers["x-user-id"];

  if (!userId || typeof userId !== "string" || !userId.trim()) {
    const error = new Error("The x-user-id header is required");
    error.statusCode = 401;
    error.code = "UNAUTHORIZED";
    throw error;
  }

  return userId.trim();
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
    }[error.code] ||
    500;

  sendJson(response, statusCode, {
    error: {
      code: error.code || "INTERNAL_SERVER_ERROR",
      message:
        statusCode === 500
          ? "An unexpected server error occurred"
          : error.message,
    },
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

export function registerRoutes(router, { eventService, bookingService }) {
  router.post(
    "/api/events",
    route(async (request, response) => {
      const event = await eventService.createEvent(request.body);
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

      sendJson(response, 200, { data: event });
    }),
  );

  router.post(
    "/api/events/:id/tiers",
    route(async (request, response) => {
      const tier = await eventService.addTier(request.params.id, request.body);

      sendJson(response, 201, { data: tier });
    }),
  );

  router.post(
    "/api/events/:id/publish",
    route(async (request, response) => {
      const event = await eventService.publishEvent(request.params.id);
      sendJson(response, 200, { data: event });
    }),
  );

  router.post(
    "/api/events/:id/unpublish",
    route(async (request, response) => {
      const event = await eventService.unpublishEvent(request.params.id);
      sendJson(response, 200, { data: event });
    }),
  );

  router.post(
    "/api/bookings",
    route(async (request, response) => {
      const userId = requireUserId(request);
      const { tierId, quantity } = request.body;

      const booking = await bookingService.createBooking(
        tierId,
        quantity,
        userId,
      );

      sendJson(response, 201, { data: booking });
    }),
  );

  router.post(
    "/api/bookings/:reference/pay",
    route(async (request, response) => {
      const userId = requireUserId(request);

      const result = await bookingService.payForBooking(
        request.params.reference,
        userId,
      );

      if (!result) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      sendJson(response, 200, { data: result });
    }),
  );

  router.post(
    "/api/bookings/:reference/cancel",
    route(async (request, response) => {
      const userId = requireUserId(request);

      const booking = await bookingService.cancelBooking(
        request.params.reference,
        userId,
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
