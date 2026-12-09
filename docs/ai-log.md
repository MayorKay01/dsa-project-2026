# AI Usage Log

## Build 1 - Event Ticketing and Booking System

AI assistance was used to:

- Understand the project structure and domain logic.
- Implement and explain the inventory functions.
- Understand FIFO queues and booking-reference lookup.
- Create a demo script and lookup benchmark.
- Debug file naming and syntax issues.

All code was reviewed and tested during development.

## Build 1 - Review and Corrections

**What AI produced:**

AI assisted with the domain modules, booking and cancellation logic, waitlist queue, terminal demo, and benchmark script.

**What I reviewed:**

- Checked the booking capacity rules.
- Ran the demo to verify booking, sold-out refusal, cancellation, and waitlist behaviour.
- Ran the benchmark comparing `Array.find()` and `Map.get()` using 100,000 bookings and 500 lookups.

**Issues and changes:**

During development, I encountered file-naming and syntax issues and corrected them. I also reviewed and refined the inventory, demo, and benchmark code, then reran the checks.

**What I learned:**

I learned how to use `Map` for fast booking-reference lookup, how a linked-list queue works using FIFO, how to handle domain errors, and how Big O explains lookup performance.

---

## Build 2 - Event Search, Sorting and Automated Testing

**AI assistance was used to:**

- Implement a stable merge sort algorithm without using the built-in `Array.sort()`.
- Develop event searching and filtering by title, venue, city, date and ticket price.
- Implement sorting by date, price and availability.
- Add event publishing and unpublishing functionality.
- Create automated tests using Node.js `node:test` and `node:assert/strict`.
- Debug syntax errors and correct date-sorting behaviour.
- Update the benchmark to work with the event publishing requirement.

**What I reviewed:**

- Checked that merge sort returns a new array without modifying the original.
- Checked that events are sorted correctly by date, price and availability.
- Tested case-insensitive searching and filtering.
- Checked that events without ticket tiers are excluded from price filtering.
- Verified event publishing and unpublishing.
- Ran the automated test suite.

**Issues and changes:**

During testing, one date-sorting test failed because events on the same calendar date were being ordered by their times instead of their titles. The comparison logic was corrected.

The benchmark also initially failed because the event was not published before bookings were created. The benchmark script was updated to publish the event before generating bookings.

**Testing results:**

- Automated tests: 25 passed, 0 failed.
- Demo script: passed.
- Benchmark: passed.
- Benchmark dataset: 100,000 bookings and 500 lookups.
- `Array.find()`: 392.8160 ms.
- `Map.get()`: 0.2151 ms.

**What I learned:**

I learned how merge sort works, why stability matters in sorting, how to build search and filter functions, how to write automated tests, and how to debug errors using terminal output. I also learned how event publishing affects the booking process and how to maintain existing functionality when introducing new features.

---

## Build 3 - Architecture, State Machine and HTTP Server

**AI assistance was used to:**

- Understand and document the layered system architecture.
- Create architecture diagrams for the system layers, data model and booking lifecycle.
- Implement the booking state machine with allowed and invalid transitions.
- Integrate booking state validation into the cancellation process.
- Implement an HTTP router with support for dynamic route parameters.
- Build an HTTP server using Node.js's built-in `node:http` module.
- Implement JSON request parsing and structured error responses.
- Implement static file serving from the `public` directory.
- Add protection against accessing files outside the public directory.
- Create automated tests for the state machine, router and HTTP server.

**What I reviewed:**

- Checked the allowed and invalid booking state transitions.
- Verified that invalid transitions are rejected with a `DomainError`.
- Reviewed the router's method and path matching.
- Tested the `/health` endpoint using a real HTTP request.
- Tested unknown API routes and invalid JSON requests.
- Verified static HTML file serving.
- A basic path traversal attempt returned 404, although the browser may have normalised the URL, so this did not conclusively verify path traversal protection.

**Issues and changes:**

During development, the temporary test route was initially placed inside the `/health` handler. This prevented the router from registering it correctly. The route was moved to the correct position, tested, and removed after testing.

The server also encountered a port conflict because another process was already using port 3000. The process was identified and stopped before restarting the server.

**Testing results:**

- Automated tests: 31 passed, 0 failed.
- Health endpoint: passed.
- Unknown API route: returned the expected JSON 404 response.
- Invalid JSON: returned the expected 400 `BAD_JSON` response.
- Static file serving: passed.
- Basic path traversal attempt: returned 404, but browser URL normalisation meant this was not a conclusive security test.

**What I learned:**

I learned how a booking state machine controls valid status changes, how an HTTP router matches requests to handlers, and how Node.js can create a web server without Express. I also learned about JSON parsing, HTTP status codes, structured error responses, static file serving and basic path traversal protection.

---

## Build 4 - REST API and End-to-End Integration

**AI assistance was used to:**

- Review the integration between HTTP routes, services, repositories and domain logic.
- Implement event search and filtering through the REST API.
- Integrate booking creation, payment and cancellation through API endpoints.
- Handle payment failures using a consistent error response.
- Use booking references for payment and cancellation routes.
- Create and improve API-level tests for booking and payment behaviour.
- Update API documentation to match the implemented routes.

**What I reviewed:**

- Checked event creation, publishing and retrieval through the API.
- Tested event searching and filtering.
- Verified successful and declined payments.
- Checked that declined payments can be retried.
- Verified that duplicate payments and payments for cancelled bookings are rejected.
- Checked that users cannot pay for another user's booking.
- Reviewed the API examples and corrected booking-reference routes.

**Testing results:**

- Automated tests: 50 passed, 0 failed.
- Successful payment: passed.
- Duplicate payment prevention: passed.
- Declined payment and retry: passed.
- Cancelled booking payment prevention: passed.
- API documentation updated.

**What I learned:**

I learned how the different layers of an application work together to provide a REST API. I also learned how services coordinate repository operations, how payment failures are handled, how booking references identify bookings through API routes, and how API-level tests verify complete application workflows.

---

## Build 5 - SQLite and the Overselling Fix

**AI assistance was used to:**

- Implement the SQLite database schema using Node.js's built-in `node:sqlite`.
- Create database connection and initialization logic.
- Implement a SQLite repository with the same interfaces as the memory repository.
- Implement atomic ticket inventory updates to prevent overselling.
- Create a database seeding script.
- Create an overselling demonstration showing the problem before the fix and the result after the fix.
- Implement automated tests for simultaneous booking attempts.
- Configure the server to use SQLite for persistent storage.

**What I reviewed:**

- Checked the four database tables: users, events, ticket tiers and bookings.
- Verified that the SQLite repository supports the required operations.
- Checked that the atomic SQL update prevents ticket sales beyond capacity.
- Ran 50 booking attempts against a ticket with capacity 1.
- Verified that only one booking succeeds and 49 are rejected.
- Confirmed that the server uses the SQLite repository.
- Restarted the server and verified that seeded event data remained in the database.

**Issues and changes:**

The server was initially configured to use the in-memory repository. This was changed to the SQLite repository to ensure data persistence.

The overselling demonstration was updated to show both the race condition before the fix and the result after the fix. The before-fix simulation showed 50 successful bookings against a capacity of 1 because all requests used stale availability reads. The after-fix demonstration used the actual SQLite repository and atomic SQL update, allowing only one booking and rejecting 49 attempts.

The seed script initially displayed the original event object with draft status even though the database record had been published. A database query confirmed that the saved event status was published.

**Testing results:**

- Automated tests: 51 passed, 0 failed.
- Before-fix demonstration: 50 successful bookings against a capacity of 1.
- After-fix demonstration: 1 successful booking and 49 rejected attempts.
- Atomic update test: passed; removing the atomic availability condition caused the test to fail.
- Seed script: passed.
- Overselling npm script: passed.
- Server startup: passed.
- SQLite persistence after server restart: verified.

**What I learned:**

I learned how relational databases store application data, how SQLite repositories interact with database tables, and why persistent storage is important. I also learned how race conditions can cause overselling and how atomic SQL updates protect limited inventory. I gained experience using `Promise.all`, database seeding, SQL constraints and automated concurrency tests.

---

## Build 6 - Frontend on Mock Data

**AI assistance was used to:**

- Create the frontend homepage and event details page using HTML.
- Create mock event and booking data.
- Implement simulated API functions for retrieving events, creating bookings, cancelling bookings and processing payments.
- Implement event search, filtering and sorting.
- Implement ticket selection, quantity validation and booking creation.
- Implement the checkout summary and ticket-hold countdown.
- Implement simulated successful and declined payment responses.
- Create reusable DOM and formatting helpers.
- Style the frontend using CSS.

**What I reviewed and tested:**

- Checked all four JavaScript files using `node --check`.
- Verified that the server serves the homepage and frontend resources.
- Opened the website in Chrome.
- Confirmed that all three mock events appear.
- Tested navigation from the homepage to an event details page.
- Created a booking and verified its reference, ticket quantity, total price and pending status.
- Verified that the countdown runs.
- Tested declined payment and confirmed that the booking remains pending and can be retried.
- Tested successful payment.
- Ran the existing automated test suite.

**Issues and changes:**

The CSS file was initially named `style.css`, while both HTML pages referenced `styles.css`. This caused a 404 response. The filename was corrected to `styles.css`, and the CSS request subsequently returned HTTP 200.

A ticket-tier option also needed a correction so that only sold-out ticket tiers are disabled.

The initial listEvents() response returned a bare array. I corrected it to return { events: [...] } to match the tutor's API response contract and updated the homepage and frontend tests accordingly.
**Testing results:**

- JavaScript syntax checks: passed.
- Homepage HTTP response: 200.
- Event page and frontend JavaScript resources: verified accessible.
- CSS HTTP response: 200 after correction.
- Browser homepage and event navigation: verified.
- Booking and checkout: verified.
- Declined payment and retry: verified.
- Successful payment: tested.
- Automated tests: 75 passed, 0 failed.

**What I learned:**

I learned how HTML, CSS and JavaScript work together to create a frontend. I also learned how browser ES modules import functions, how mock API functions simulate server requests, how DOM elements display event data, and how booking and payment workflows can be tested in a browser.

### Build 6 – Tutor requirement alignment

- Reviewed the tutor's Build 6 requirement for the DOM helper.
- The helper was initially named `createElement`; the tutor specifically required `el(tag, props, children)`.
- Renamed the helper to `el` in `public/js/ui.js` and updated its imports and usages in `home.js` and `event.js`.
- Re-ran the full test suite: 75 passed, 0 failed.
- Verified `git diff --check` reported no errors.

---

## Build 7 - Authentication, Roles and Connected Frontend

**AI assistance was used to:**

- Implement password hashing and verification using Node.js `crypto.scrypt`.
- Implement signed HS256 authentication tokens with expiration.
- Create signup, login and current-user authentication endpoints.
- Implement role-based authorization for attendees, organizers and staff.
- Replace the `x-user-id` approach with bearer-token authentication.
- Add ownership checks so attendees can only access their own bookings and organizers can only modify their own events.
- Connect the frontend to the real API using `fetch`.
- Implement session management, login and signup pages, the My Tickets page and the Organizer Dashboard.
- Implement SQLite persistence and transactional booking and cancellation operations.
- Create and improve automated tests for authentication, authorization, ownership, database persistence and frontend API behaviour.

**What I reviewed and tested:**

- Verified that passwords are stored as hashes rather than plaintext.
- Tested password verification, unique salts and malformed password hashes.
- Tested valid, invalid, modified and expired authentication tokens.
- Verified signup, login and current-user authentication.
- Tested invalid email addresses, short passwords, duplicate emails and unsupported roles.
- Checked that attendees cannot create events or access organizer-only routes.
- Checked that organizers cannot modify another organizer's events.
- Verified that attendees can only access their own bookings.
- Tested GET /api/bookings/:reference to confirm the booking owner receives their booking and another attendee receives 404 NOT_FOUND.
- Tested that another attendee cannot pay for or cancel someone else's booking.
- Verified that booking cancellation releases reserved seats only once, including simultaneous cancellation attempts.
- Tested SQLite persistence after closing and reopening the database.
- Tested the login, event, booking, payment, My Tickets and Organizer Dashboard workflows in the browser.
- Ran the complete automated test suite.

**Issues and changes:**

During development, the SQLite database connection was improved to create missing parent directories and use Write-Ahead Logging (WAL) with a busy timeout for file-based databases.

The SQLite repository tests initially had an incorrectly structured cancellation test section. The tests were separated into independent tests for normal cancellation and simultaneous cancellation.

A booking ownership check for cancellation initially returned `FORBIDDEN`. The tutor's Build 7 requirement specified `NOT_FOUND` for attempts to access another attendee's booking. This was corrected, and an API test was added to verify that another attendee receives a 404 response and the original booking remains pending.

**Testing results:**

- Final automated tests: 109 passed, 0 failed.
- Password hashing and verification: passed.
- Token signing and verification: passed.
- Authentication and authorization tests: passed.
- Organizer ownership tests: passed.
- Attendee booking privacy tests: passed.
- SQLite persistence tests: passed.
- Overselling and simultaneous cancellation tests: passed.
- Frontend API tests: passed.
- Browser workflows: verified.

**What I learned:**

I learned the difference between authentication and authorization, how passwords can be securely hashed, and how signed tokens are used to authenticate API requests. I also learned how role-based access control protects different parts of an application, how ownership checks protect users' data, and how a frontend communicates with a real backend API using `fetch`. I gained more experience working with SQLite transactions, persistent storage, automated testing and debugging a connected full-stack application.

## Build 8 — Refunds, Waitlist and Booking Expiry

**Implementation:**

- Added a controllable clock for predictable time-based tests.
- Implemented refund policies: 100% at least 7 days before an event, 50% at least 2 days before, and 0% under 2 days.
- Added paid booking cancellation, mock refunds and protection against duplicate cancellation.
- Implemented FIFO waitlists with timed ticket offers.
- Added offer acceptance, expiry and automatic progression to the next person.
- Added automatic expiry of unpaid booking holds and release of reserved seats.
- Integrated waitlist endpoints and frontend refund previews, waitlist joining and offer countdowns.

**Issues and changes:**

- Fixed expired bookings returning `INVALID_TRANSITION` instead of `BOOKING_EXPIRED` when payment was attempted after maintenance had already expired the booking.
- Added tests to verify that cancelling twice does not release seats more than once.
- Improved frontend countdown handling by clearing old intervals before rendering updated offers.

**Testing results:**

- Refund policy boundary tests: passed.
- Waitlist FIFO and duplicate-entry tests: passed.
- Offer expiry and progression tests: passed.
- Unpaid booking expiry tests: passed.
- Full automated test suite: 123 passed, 0 failed.
- JavaScript syntax checks: passed.
- `git diff --check`: passed.

**What I learned:**

I learned how to implement time-based business rules, calculate refunds using exact date boundaries, manage FIFO waitlists, reserve seats during timed offers, and expire unpaid bookings. I also gained experience using controllable clocks for testing, preventing duplicate seat releases, and coordinating background maintenance jobs with repository and service logic.

---

## Build 9 — Accidental CSRF API Changes and Correction

During Build 9 follow-up work, an unrelated prompt accidentally introduced
CSRF token state, a CSRF recovery request, automatic retry logic, and a
`requestOnce()` refactor in `public/js/api.js`. These changes were not part of
the Build 9 requirements.

The scope error was identified when the requested work was clarified as
removing only the accidental CSRF changes. The API file's consumers were
checked before editing. The CSRF state, recovery helper, error predicate,
retry path, request-helper refactor, and added credentials option were removed.
The existing request behavior was restored, while `checkInTicket()` and the
`logout()` export were preserved.

After the correction, `node --test test/frontend-api.test.js` passed all 19
tests and `git diff --check` passed. The temporary CSRF changes were not
deployed or merged.
