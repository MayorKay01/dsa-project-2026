import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./http/app.js";
import { registerRoutes } from "./http/routes.js";
import { createSqliteRepository } from "./repositories/sqlite.js";
import { createEventService } from "./services/eventService.js";
import { createBookingService } from "./services/bookingService.js";
import { createAuthService } from "./services/authService.js";
import { createSeatService } from "./services/seatService.js";
import { createWaitlistService } from "./services/waitlistService.js";
import { createCheckInService } from "./services/checkinService.js";
import { createMaintenanceJob } from "./jobs/maintenance.js";
import { createClock } from "./lib/clock.js";
import { createMockPaymentGateway } from "./lib/mockPaymentGateway.js";
import { assertTokenConfiguration } from "./lib/token.js";

try {
  assertTokenConfiguration();
} catch (error) {
  console.error(`Server configuration error: ${error.message}`);
  process.exit(1);
}

const clock = createClock();

const repository = createSqliteRepository(undefined, { clock });
const paymentGateway = createMockPaymentGateway();

const eventService = createEventService(repository);
const authService = createAuthService(repository);

const seatService = createSeatService(repository);
const waitlistService = createWaitlistService(repository, seatService, {
  clock,
  waitlistOfferMs: config.waitlistOfferMs,
});
const bookingService = createBookingService(repository, paymentGateway, {
  clock,
  waitlistService,
});
const checkInService = createCheckInService(repository, { clock });

const maintenanceJob = createMaintenanceJob(repository, waitlistService, {
  clock,
});

const app = createApp({
  configureRouter(router) {
    registerRoutes(router, {
      eventService,
      bookingService,
      authService,
      waitlistService,
      checkInService,
    });
  },
});

const server = createServer(app);

const maintenanceInterval = setInterval(() => {
  maintenanceJob.run().catch((error) => {
    console.error("Maintenance job failed:", error);
  });
}, 60_000);

maintenanceInterval.unref();

server.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});
