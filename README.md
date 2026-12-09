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
npm install
```

## Available Commands

Run automated tests:

```bash
npm test
```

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

Paid tickets include a signed QR token. Set `TICKET_SIGNING_SECRET` in the
server process environment to a secret of at least 32 characters before
displaying paid tickets. The application does not provide a fallback secret;
never expose or commit this value.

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
│   └── user-stories.md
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

## Author

MayorKay
