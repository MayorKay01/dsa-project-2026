import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./http/app.js";
import { registerRoutes } from "./http/routes.js";
import { createSqliteRepository } from "./repositories/sqlite.js";
import { createEventService } from "./services/eventService.js";
import { createBookingService } from "./services/bookingService.js";
import { createAuthService } from "./services/authService.js";
import { createMockPaymentGateway } from "./lib/mockPaymentGateway.js";

const repository = createSqliteRepository();
const paymentGateway = createMockPaymentGateway();

const eventService = createEventService(repository);
const bookingService = createBookingService(repository, paymentGateway);
const authService = createAuthService(repository);

const app = createApp({
  configureRouter(router) {
    registerRoutes(router, {
      eventService,
      bookingService,
      authService,
    });
  },
});

const server = createServer(app);

server.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});
