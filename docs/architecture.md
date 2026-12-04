# System Architecture

## 1. Layer Architecture

The system follows a layered architecture. Each layer has a defined responsibility and communicates only with the layer below it.

```mermaid
flowchart TD
    A[Routes / HTTP Layer] --> B[Services Layer]
    B --> C[Rules / Domain Layer]
    B --> D[Repositories / Data Layer]
```

### Layer responsibilities

- **Routes / HTTP Layer:** Handles HTTP requests, validates request format and sends responses. It may call services but must not contain business rules or access data directly.
- **Services Layer:** Coordinates application operations and connects routes to domain rules and repositories. It must not handle HTTP-specific response formatting.
- **Rules / Domain Layer:** Enforces business rules, validates operations and controls booking state transitions. It must not depend on HTTP routes.
- **Repositories / Data Layer:** Responsible for storing and retrieving application data. It must not contain HTTP handling or application workflow decisions.

**Implementation note:** The architecture is implemented across the HTTP routes, services, domain logic and repository layers. Services coordinate application operations, repositories handle data access, and the mock payment gateway simulates payment processing. The current repository stores data in memory, so data is lost when the server restarts.

## 2. Data Model

The main entities in the event ticketing system are events, ticket tiers, bookings and users.

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : makes
    EVENTS ||--|{ TICKET_TIERS : contains
    TICKET_TIERS ||--o{ BOOKINGS : receives

    USERS {
        string id
        string name
        string email
    }

    EVENTS {
        string id
        string title
        string city
        string venue
        datetime startsAt
        string status
    }

    TICKET_TIERS {
        string id
        string eventId
        string name
        integer priceCents
        integer capacity
        integer sold
    }

    BOOKINGS {
        string id
        string reference
        string tierId
        string userId
        integer quantity
        integer totalCents
        string status
    }
```

### Entity relationships

- One event can contain multiple ticket tiers.
- Each ticket tier belongs to one event.
- A user can make multiple bookings.
- Each booking belongs to one ticket tier.
- A ticket tier can receive multiple bookings.

## 3. Booking Lifecycle

A booking follows an explicit state machine. Only the transitions shown below are allowed.

```mermaid
stateDiagram-v2
    [*] --> pending

    pending --> paid
    pending --> cancelled

    paid --> checked_in
    paid --> refunded
    paid --> cancelled

    cancelled --> [*]
    refunded --> [*]
    checked_in --> [*]
```

### Booking states

| State      | Description                                            |
| ---------- | ------------------------------------------------------ |
| pending    | Booking has been created but payment is not confirmed. |
| paid       | Payment has been confirmed.                            |
| cancelled  | Booking has been cancelled.                            |
| refunded   | Payment has been refunded.                             |
| checked_in | Attendee has checked in.                               |

### Allowed transitions

| Current state | Allowed next states             |
| ------------- | ------------------------------- |
| pending       | paid, cancelled                 |
| paid          | checked_in, refunded, cancelled |
| cancelled     | None                            |
| refunded      | None                            |
| checked_in    | None                            |

The states `cancelled`, `refunded` and `checked_in` are final states. No further transitions are permitted from them.

Illegal transitions throw a `DomainError` with the code `INVALID_TRANSITION`.
