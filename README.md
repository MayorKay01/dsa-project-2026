# DSA 2026 Capstone Project

A JavaScript event booking system developed as part of the 2026 Data Structures and Algorithms software engineering capstone project.

## Features

### Build 1 — Core Booking System

- Event and ticket tier creation.
- Ticket booking and cancellation.
- Booking reference lookup using JavaScript Maps.
- FIFO waitlist management.
- Ticket capacity validation.

### Build 2 — Event Search and Sorting

- Search events by title and venue.
- Filter events by city, date and ticket price.
- Filter events by ticket availability.
- Sort events by date, price and availability.
- Custom stable merge sort implementation.
- Automated tests using Node.js test runner.

### Build 3 — Architecture, State Machine and HTTP Server

- Layered system architecture documentation.
- Event, ticket tier, booking and user data model documentation.
- Booking lifecycle state machine.
- Validation of allowed and invalid booking state transitions.
- HTTP server built with Node.js `node:http`.
- Router supporting HTTP methods and dynamic route parameters.
- JSON error handling for invalid requests.
- Static file serving from the `public/` directory.
- Protection against path traversal outside the public directory.
- Health check endpoint at `/health`.

### Build 9 — Ticket Security and Check-In

- HMAC-SHA256 signed ticket tokens use a separate `TICKET_SIGNING_SECRET`.
- Paid tickets display locally generated QR codes; tokens are not sent to an
  external QR service.
- Staff check-in validates ticket status and event ownership, records the first
  scan, and safely rejects duplicate and concurrent scans.
- HTTP security headers and per-IP rate limits protect login and check-in.
- GitHub Actions runs the test suite on pushes and pull requests.

## Technologies

- JavaScript (ES Modules)
- Node.js
- Node.js built-in HTTP module
- Node.js built-in test runner
- Git and GitHub
- Mermaid diagrams

## Installation

Clone the repository:

```bash
git clone https://github.com/MayorKay01/dsa-project-2026.git
```

Navigate into the project:

```bash
cd dsa-project-2026
```

Install dependencies:

```bash
npm ci
```

Node.js 22.13 or newer is required.

## Available Commands

Run automated tests:

```bash
npm test
```

The suite includes a real headless Chrome acceptance test for event publishing,
attendee signup and payment, ticket QR display, and staff check-in. Install
Chrome or Chromium locally, or set `CHROME_BIN` to its executable path.

Run the booking system demo:

```bash
npm run demo
```

Run the booking lookup benchmark:

```bash
npm run benchmark
```

## HTTP Server

Start the server using:

```bash
npm start
```

By default, the server runs at:

```text
http://localhost:3000
```

The server supports:

| Method | Endpoint  | Description                                |
| ------ | --------- | ------------------------------------------ |
| GET    | `/health` | Returns the server health status           |
| GET    | `/`       | Serves the static `public/index.html` file |

The server uses the `PORT` environment variable when provided. The default port is `3000`.

The server requires two separate secrets. `JWT_SECRET` signs login and session
tokens. `TICKET_SIGNING_SECRET` signs ticket tokens used in QR codes. Each must
be at least 32 characters, and the application has no fallback secrets.

The [`.env.example`](.env.example) file is a template only. The application
does not automatically load `.env` or `.env.example`; configure both variables
in the environment of the process that runs the server. Generate two different
random secrets locally with Node.js:

```bash
node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log('JWT_SECRET=' + randomBytes(32).toString('base64url')); console.log('TICKET_SIGNING_SECRET=' + randomBytes(32).toString('base64url'))"
```

Set the generated values in the same shell that runs the server. For
PowerShell:

```powershell
$env:JWT_SECRET = "<generated-JWT-secret>"
$env:TICKET_SIGNING_SECRET = "<generated-ticket-secret>"
npm start
```

For Bash:

```bash
export JWT_SECRET="<generated-JWT-secret>"
export TICKET_SIGNING_SECRET="<generated-ticket-secret>"
npm start
```

Use different random secrets per environment. Never commit or expose real
secret values.

Staff can use `/checkin.html` to submit an event ID and a scanned or pasted
ticket token. The page sends these to `POST /api/checkin`; the API only accepts
staff accounts, records the first check-in time, and reports that time for
duplicate scans. Public signup cannot assign the staff role. A trusted
operator creates staff accounts locally with `npm run provision:staff`; there
is no public provisioning endpoint.

Before running the command, set `DATABASE_PATH` to the absolute path of the
existing SQLite database used by the server. The command refuses a missing
database and checks it in read-only mode for the application's core `users`,
`events`, `ticket_tiers`, and `bookings` tables and their required columns. A
present `waitlist_entries` table is also checked. This accepts older app
databases missing known migration-added columns and databases from before the
waitlist table was introduced. The command asks you to confirm the resolved
path before it opens the database through the normal initializer (and applies
any pending schema migrations). It then prompts for the staff member's name
and email, followed by a hidden password prompt. The
password is never accepted as a command-line argument or printed. Use a
password from 8 to 1024 characters. The email is trimmed and lowercased, and
an existing account with the same normalized email is rejected.

PowerShell example:

```powershell
$env:DATABASE_PATH = "C:\path\to\existing\ticketing.db"
npm run provision:staff
```

Bash example:

```bash
export DATABASE_PATH="/path/to/existing/ticketing.db"
npm run provision:staff
```

The application does not automatically load `.env`; set `DATABASE_PATH` in
the terminal running the command. The command exits without opening a
writable database when it is not run directly in an interactive terminal.

GitHub Actions uses Node.js 22, installs from `package-lock.json` with `npm ci`,
and runs `npm test` for every push and pull request.

Example health check response:

```json
{
  "status": "ok"
}
```

## Project Structure

```text
dsa-project-2026/
├── docs/
│   ├── ai-log.md
│   ├── architecture.md
│   ├── build-2.md
│   ├── security-checklist.md
│   └── user-stories.md
├── .github/
│   └── workflows/
│       └── ci.yml
├── public/
│   └── index.html
├── scripts/
│   ├── benchmark-lookup.js
│   └── demo.js
├── src/
│   ├── config.js
│   ├── server.js
│   ├── domain/
│   │   ├── bookingStateMachine.js
│   │   ├── errors.js
│   │   ├── eventSearch.js
│   │   ├── ids.js
│   │   ├── inventory.js
│   │   ├── sorting.js
│   │   └── waitlistQueue.js
│   └── http/
│       ├── app.js
│       └── router.js
├── test/
│   ├── booking-state-machine.test.js
│   ├── build-2.test.js
│   └── http.test.js
├── package.json
├── package-lock.json
└── README.md
```

## Testing

The project uses Node.js's built-in test runner.

Run all tests with:

```bash
npm test
```

The tests cover:

- Event creation and validation.
- Ticket tier creation.
- Event publishing and visibility.
- Event searching, filtering and sorting.
- Stable merge sort.
- Booking and inventory validation.
- Booking state transitions.
- HTTP router behaviour.
- HTTP health endpoint.
- The complete Build 9 browser journey from event creation through successful
  staff check-in.

## Author

MayorKay
