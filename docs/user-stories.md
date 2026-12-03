# Event Ticketing System — Product Backlog

## Build 2 User Stories

### S02 — Create an Event

**User Story:**

As an organizer, I want to create an event with a title, city, venue and date, so that people can find it.

**Acceptance Criteria:**

- Given an organizer, when they create an event with a title, city, venue and valid date, then the event is saved as a draft with a new ID and does not appear on the public list.
- Missing title or city, or an invalid date, must return a `VALIDATION` error and save nothing.

### S03 — Add Ticket Tiers

**User Story:**

As an organizer, I want to add ticket tiers with a price and capacity, so that attendees can choose their preferred tickets.

**Acceptance Criteria:**

- Given a draft event, when the organizer adds a General tier at 500000 kobo with a capacity of 100, then it is saved with 0 sold and 100 seats left.
- A price that is not a whole number or a capacity below 1 must return `VALIDATION`.
- A nonexistent event ID must return `NOT_FOUND`.

### S04 — Publish and Unpublish Events

**User Story:**

As an organizer, I want to publish and unpublish an event, so that I can control when people can see and book it.

**Acceptance Criteria:**

1. Given an event saved as a draft with at least one ticket tier, when the organizer publishes it, then its status changes to `published` and it appears in the public event list.
2. Given an event that is currently published, when the organizer unpublishes it, then its status changes to `draft` and it no longer appears in the public event list.
3. Given an event with no ticket tiers, when the organizer tries to publish it, then the system throws an `INVALID_STATE` error and the event remains a draft.

### S05 — Search, Filter and Sort Events

**User Story:**

As an attendee, I want to search, filter and sort published events, so that I can find events that suit my preferences.

**Acceptance Criteria:**

- Searching for `JAZZ` returns only Abuja Jazz Night when the available events are Lagos Tech Meetup and Abuja Jazz Night.
- City filtering must be case-insensitive and use an exact match.
- Maximum-price filtering compares the cheapest ticket tier. Events without tiers are excluded from price filtering.
- Price sorting displays the cheapest events first.
- Date sorting displays the earliest events first. Events on the same date retain title order.
- Date-only `to` filtering includes an event taking place at 5 PM on 2026-12-05.
- Invalid dates, fractional prices and unknown sorting options return `VALIDATION`.
- Searching, filtering and sorting must not modify the original event list.

### S06 — Book Tickets

**User Story:**

As an attendee, I want to book tickets for a published event, so that I can reserve my place.

**Acceptance Criteria:**

- Given a published event with 3 seats left, when an attendee books 2 tickets, then a pending booking is created for 2 seats and 1 seat remains.
- Given only 1 seat is left, when an attendee tries to book 2 tickets, then the system returns `SOLD_OUT` and makes no changes.
- A quantity of 0, a negative number, a fractional number or a quantity greater than 10 returns `VALIDATION`.

### S16 — Automated Tests

**User Story:**

As a developer, I want automated tests for the event ticketing system, so that I can verify that the system behaves correctly.

**Acceptance Criteria:**

- Running `npm test` executes all automated tests.
- The test command passes when all tests pass.
- The test command fails when any test fails.

---

## Build 2 Definition of Done

A user story is considered complete when:

- All its acceptance criteria are implemented.
- Automated tests cover its acceptance criteria.
- Tests pass successfully.
- The implementation follows the project rules.
- The code is reviewed and committed to the Build 2 branch.
