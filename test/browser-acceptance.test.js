import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createApp } from "../src/http/app.js";
import { registerRoutes } from "../src/http/routes.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createAuthService } from "../src/services/authService.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import { createCheckInService } from "../src/services/checkinService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import { createClock } from "../src/lib/clock.js";
import { hashPassword } from "../src/lib/password.js";

process.env.JWT_SECRET ||= "browser-acceptance-test-jwt-secret-32-characters";
process.env.TICKET_SIGNING_SECRET ||=
  "browser-acceptance-test-ticket-secret-32-characters";

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROME_PATH,
    process.platform === "win32"
      ? join(process.env.PROGRAMFILES || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe")
      : null,
    process.platform === "win32"
      ? join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe")
      : null,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  return candidates.find((candidate) => existsSync(candidate));
}

async function waitUntil(check, description, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(
    `Timed out waiting for ${description}${lastError ? `: ${lastError.message}` : ""}`,
  );
}

async function connectChrome(chromePath, profilePath) {
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      "--remote-allow-origins=*",
      `--user-data-dir=${profilePath}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  const activePortFile = join(profilePath, "DevToolsActivePort");
  const portText = await waitUntil(() => {
    if (chrome.exitCode !== null) {
      throw new Error(`Chrome exited with code ${chrome.exitCode}`);
    }
    return existsSync(activePortFile) ? readFileSync(activePortFile, "utf8") : null;
  }, "Chrome DevTools startup", 15_000);
  const [port] = portText.split(/\r?\n/);
  const targetResponse = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
    method: "PUT",
  });
  if (!targetResponse.ok) {
    chrome.kill();
    throw new Error(`Chrome DevTools target creation failed (${targetResponse.status})`);
  }
  const target = await targetResponse.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timeout);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Chrome DevTools timed out on ${method}`));
      }, 10_000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async (expression) => {
    const response = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(
        response.exceptionDetails.exception?.description ||
          response.exceptionDetails.text,
      );
    }
    return response.result?.value;
  };

  await send("Page.enable");
  await send("Runtime.enable");

  return {
    chrome,
    socket,
    send,
    evaluate,
    async navigate(url) {
      await send("Page.navigate", { url });
    },
    async waitFor(expression, description, timeoutMs) {
      return waitUntil(
        async () => {
          const result = await evaluate(expression);
          return result ? result : false;
        },
        description,
        timeoutMs,
      );
    },
    async close() {
      for (const request of pending.values()) {
        clearTimeout(request.timeout);
        request.reject(new Error("Browser session closed"));
      }
      pending.clear();
      socket.close();
      if (chrome.exitCode === null) {
        const exited = new Promise((resolve) => chrome.once("exit", resolve));
        chrome.kill();
        await Promise.race([
          exited,
          new Promise((resolve) => setTimeout(resolve, 5_000)),
        ]);
      }
    },
  };
}

function fieldExpression(selector, value) {
  return `(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    if (!field) throw new Error("Missing form field ${selector}");
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`;
}

test("browser acceptance: organizer publishes, attendee buys and opens QR, staff checks in", {
  timeout: 120_000,
}, async () => {
  const chromePath = findChrome();
  assert.ok(
    chromePath,
    "Chrome is required for browser acceptance tests (set CHROME_BIN to its executable)",
  );

  const profilePath = mkdtempSync(join(tmpdir(), "ticketing-browser-profile-"));
  const db = createDatabase(":memory:");
  const repository = createSqliteRepository(db);
  const clock = createClock();
  const staffEmail = `browser-staff-${Date.now()}@example.com`;
  const staffPassword = "browser-staff-password-123";
  await repository.createUser({
    name: "Browser Test Staff",
    email: staffEmail,
    passwordHash: await hashPassword(staffPassword),
    role: "staff",
  });

  const seatService = createSeatService(repository);
  const waitlistService = createWaitlistService(repository, seatService, {
    clock,
  });
  const bookingService = createBookingService(
    repository,
    createMockPaymentGateway(),
    { clock, waitlistService },
  );
  const authService = createAuthService(repository);
  const checkInService = createCheckInService(repository, { clock });
  const app = createApp({
    configureRouter(router) {
      registerRoutes(router, {
        eventService: createEventService(repository),
        bookingService,
        authService,
        waitlistService,
        checkInService,
      });
    },
  });
  const server = createServer(app);
  let browser;

  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    browser = await connectChrome(chromePath, profilePath);

    const organizerId = `organizer-${Date.now()}`;
    const organizerEmail = `${organizerId}@example.com`;
    await browser.navigate(`${baseUrl}/login.html`);
    await browser.waitFor(
      "document.readyState === 'complete' && document.querySelector('#show-signup') !== null",
      "login page scripts",
    );
    await browser.evaluate("document.querySelector('#show-signup').click()");
    await browser.evaluate(fieldExpression("#signup-form [name=name]", "Test Organizer"));
    await browser.evaluate(fieldExpression("#signup-form [name=email]", organizerEmail));
    await browser.evaluate(fieldExpression("#signup-form [name=password]", "organizer-password-123"));
    await browser.evaluate(fieldExpression("#signup-form [name=role]", "organizer"));
    await browser.evaluate("document.querySelector('#signup-form').requestSubmit()");
    await browser.waitFor(
      "location.pathname.endsWith('/organizer.html') && document.querySelector('#organizer-loading')?.hidden",
      "organizer dashboard after registration",
    );

    const eventTitle = `Browser Acceptance ${Date.now()}`;
    const startsAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    await browser.evaluate(fieldExpression("#event-form [name=title]", eventTitle));
    await browser.evaluate(fieldExpression("#event-form [name=city]", "Lagos"));
    await browser.evaluate(fieldExpression("#event-form [name=venue]", "Browser Test Hall"));
    await browser.evaluate(fieldExpression("#event-form [name=startsAt]", startsAt));
    await browser.evaluate("document.querySelector('#event-form').requestSubmit()");
    await browser.waitFor(
      "document.querySelector('#organizer-success').textContent.includes('Event created successfully')",
      "organizer event creation",
    );
    await browser.waitFor(
      "document.querySelector('.tier-form [name=name]') !== null",
      "ticket tier form after event refresh",
    );

    await browser.evaluate(fieldExpression(".tier-form [name=name]", "General"));
    await browser.evaluate(fieldExpression(".tier-form [name=price]", "25.00"));
    await browser.evaluate(fieldExpression(".tier-form [name=capacity]", "5"));
    await browser.evaluate("document.querySelector('.tier-form').requestSubmit()");
    await browser.waitFor(
      "document.querySelector('#organizer-success').textContent.includes('Ticket tier added successfully')",
      "organizer ticket tier creation",
    );
    await browser.waitFor(
      "[...document.querySelectorAll('#organizer-events button')].some(button => button.textContent.trim() === 'Publish event' && !button.disabled)",
      "publish action",
    );
    await browser.evaluate(`(() => [...document.querySelectorAll('#organizer-events button')].find(button => button.textContent.trim() === 'Publish event').click())()`);
    await browser.waitFor(
      "[...document.querySelectorAll('#organizer-events button')].some(button => button.textContent.trim() === 'Unpublish event')",
      "event publication",
    );
    const event = await browser.evaluate(`(async () => {
      const token = localStorage.getItem('event_ticketing_token');
      const response = await fetch('/api/organizer/events', { headers: { Authorization: 'Bearer ' + token } });
      const body = await response.json();
      return body.data.find(item => item.title === ${JSON.stringify(eventTitle)});
    })()`);
    assert.ok(event?.id, "organizer can retrieve the published event");
    assert.equal(event.status, "published");

    await browser.evaluate("document.querySelector('#logout-button').click()");
    await browser.waitFor(
      "location.pathname.endsWith('/login.html') && document.readyState === 'complete' && document.querySelector('#show-signup') !== null",
      "organizer logout and login page scripts",
    );
    const attendeeEmail = `attendee-${Date.now()}@example.com`;
    await browser.evaluate("document.querySelector('#show-signup').click()");
    await browser.waitFor(
      "!document.querySelector('#signup-form').hidden",
      "attendee signup form",
    );
    await browser.evaluate(fieldExpression("#signup-form [name=name]", "Test Attendee"));
    await browser.evaluate(fieldExpression("#signup-form [name=email]", attendeeEmail));
    await browser.evaluate(fieldExpression("#signup-form [name=password]", "attendee-password-123"));
    await browser.evaluate(fieldExpression("#signup-form [name=role]", "attendee"));
    await browser.evaluate("document.querySelector('#signup-form').requestSubmit()");
    await browser.waitFor("location.pathname.endsWith('/tickets.html')", "attendee registration");

    await browser.navigate(`${baseUrl}/event.html?id=${encodeURIComponent(event.id)}`);
    await browser.waitFor(
      "!document.querySelector('#booking-section').hidden && document.querySelector('#ticket-tier option')",
      "published event ticket options",
    );
    await browser.evaluate(fieldExpression("#quantity", "1"));
    await browser.evaluate("document.querySelector('#booking-form').requestSubmit()");
    await browser.waitFor(
      "!document.querySelector('#checkout-section').hidden && document.querySelector('#booking-summary').textContent.includes('Status: pending')",
      "attendee booking and checkout",
    );
    await browser.evaluate("document.querySelector('#pay-success').click()");
    await browser.waitFor(
      "document.querySelector('#payment-message').textContent.includes('Payment successful')",
      "attendee mock payment",
    );
    const booking = await browser.evaluate(`(async () => {
      const token = localStorage.getItem('event_ticketing_token');
      const response = await fetch('/api/bookings/mine', { headers: { Authorization: 'Bearer ' + token } });
      const body = await response.json();
      return body.data.find(item => item.event?.title === ${JSON.stringify(eventTitle)});
    })()`);
    assert.ok(booking?.ticketToken, "paid attendee booking receives a signed token");

    await browser.navigate(`${baseUrl}/tickets.html`);
    const qr = await browser.waitFor(
      "(() => { const image = document.querySelector('.ticket-qr-image'); return image && image.src.startsWith('data:image/') && image.alt.includes('Browser Acceptance'); })()",
      "paid ticket QR image",
    );
    assert.equal(qr, true);

    await browser.evaluate("document.querySelector('#logout-button').click()");
    await browser.waitFor(
      "location.pathname.endsWith('/login.html') && document.readyState === 'complete' && document.querySelector('#login-form') !== null",
      "attendee logout and login page scripts",
    );
    await browser.evaluate(fieldExpression("#login-form [name=email]", staffEmail));
    await browser.evaluate(fieldExpression("#login-form [name=password]", staffPassword));
    await browser.evaluate("document.querySelector('#login-form').requestSubmit()");
    await browser.waitFor(
      "location.pathname.endsWith('/checkin.html') && !document.querySelector('#checkin-panel').hidden",
      "staff login and check-in page",
    );
    await browser.evaluate(fieldExpression("#event-id", event.id));
    await browser.evaluate(fieldExpression("#ticket-token", booking.ticketToken));
    await browser.evaluate("document.querySelector('#checkin-form').requestSubmit()");
    const checkInResult = await browser.waitFor(
      "(() => { const result = document.querySelector('#checkin-result'); return !result.hidden && result.textContent.includes('Ticket ' + " + JSON.stringify(booking.reference) + " + ' checked in at'); })()",
      "successful check-in displayed in browser",
    );
    assert.equal(checkInResult, true);

    const firstCheckInMessage = await browser.evaluate(
      "document.querySelector('#checkin-result').textContent",
    );
    const firstSavedBooking = await repository.getBookingByReference(
      booking.reference,
    );
    assert.ok(Number.isSafeInteger(firstSavedBooking.checkedInAt));

    await browser.evaluate(
      fieldExpression("#ticket-token", booking.ticketToken),
    );
    await browser.evaluate("document.querySelector('#checkin-form').requestSubmit()");
    await browser.waitFor(
      "!document.querySelector('#checkin-result').hidden && document.querySelector('#checkin-result').textContent.startsWith('This ticket was first checked in at')",
      "duplicate-scan result displayed in browser",
    );
    const duplicateCheckInMessage = await browser.evaluate(
      "document.querySelector('#checkin-result').textContent",
    );
    const duplicateSavedBooking = await repository.getBookingByReference(
      booking.reference,
    );

    const firstDisplayedTime = firstCheckInMessage.slice(
      firstCheckInMessage.lastIndexOf(" at ") + 4,
    );
    const duplicateDisplayedTime = duplicateCheckInMessage.slice(
      duplicateCheckInMessage.lastIndexOf(" at ") + 4,
    );
    assert.equal(duplicateDisplayedTime, firstDisplayedTime);
    assert.equal(duplicateSavedBooking.checkedInAt, firstSavedBooking.checkedInAt);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(profilePath, { recursive: true, force: true });
  }
});
