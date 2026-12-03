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
