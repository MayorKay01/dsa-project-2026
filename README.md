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

## Technologies

- JavaScript (ES Modules)
- Node.js
- Git and GitHub
- Node.js built-in test runner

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

## Project Structure

```text
dsa-project-2026/
├── docs/
│   ├── ai-log.md
│   ├── build-2.md
│   └── user-stories.md
├── scripts/
│   ├── benchmark-lookup.js
│   └── demo.js
├── src/
│   └── domain/
│       ├── errors.js
│       ├── eventSearch.js
│       ├── ids.js
│       ├── inventory.js
│       ├── sorting.js
│       └── waitlistQueue.js
├── test/
│   └── build-2.test.js
├── package.json
└── README.md
```

## Author

MayorKay
