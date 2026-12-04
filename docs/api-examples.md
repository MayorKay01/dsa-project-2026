# REST API Examples

The API runs locally at:

`http://localhost:3000`

Start the server with:

```bash
npm start
```

For JSON requests, use the `Content-Type: application/json` header.

Booking requests also require an `x-user-id` header to identify the user.

## 1. Health Check

**GET** `/health`

Checks whether the server is running.

```bash
curl http://localhost:3000/health
```

## 2. Create an Event

**POST** `/api/events`

Request:

```json
{
  "title": "JavaScript Conference",
  "city": "Lagos",
  "venue": "Convention Centre",
  "startsAt": "2027-06-15T10:00:00.000Z"
}
```

Example:

```bash
curl -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -d '{"title":"JavaScript Conference","city":"Lagos","venue":"Convention Centre","startsAt":"2027-06-15T10:00:00.000Z"}'
```

A successful request returns `201 Created`.

New events begin with `draft` status.

## 3. Add a Ticket Tier

**POST** `/api/events/:id/tiers`

Replace `:id` with the event ID.

Request:

```json
{
  "name": "Regular",
  "priceCents": 500000,
  "capacity": 50
}
```

Example:

```bash
curl -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "Content-Type: application/json" \
  -d '{"name":"Regular","priceCents":500000,"capacity":50}'
```

Prices are represented as whole cents.

## 4. Publish an Event

**POST** `/api/events/:id/publish`

```bash
curl -X POST http://localhost:3000/api/events/EVENT_ID/publish
```

An event must have at least one ticket tier before it can be published.

## 5. Unpublish an Event

**POST** `/api/events/:id/unpublish`

```bash
curl -X POST http://localhost:3000/api/events/EVENT_ID/unpublish
```

## 6. List Published Events

**GET** `/api/events`

```bash
curl http://localhost:3000/api/events
```

Returns published event summaries.

## 7. Retrieve an Event

**GET** `/api/events/:id`

```bash
curl http://localhost:3000/api/events/EVENT_ID
```

## 8. Search and Filter Events

**GET** `/api/events`

The endpoint accepts query parameters supported by the event search domain.

Example:

```bash
curl "http://localhost:3000/api/events?city=Lagos"
```

Other supported search options include title and venue searches, maximum ticket price, date ranges, sorting, and availability filtering.

## 9. Create a Booking

**POST** `/api/bookings`

Headers:

- `Content-Type: application/json`
- `x-user-id: user-123`

Request:

```json
{
  "tierId": "TIER_ID",
  "quantity": 2
}
```

Example:

```bash
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: user-123" \
  -d '{"tierId":"TIER_ID","quantity":2}'
```

A new booking starts with `pending` status.

## 10. Pay for a Booking

POST /api/bookings/:reference/pay

Example:

```bash
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "x-user-id: user-123"
```

The mock payment gateway simulates payment processing.

Only the user who created the booking can pay for it.

Successful payment changes the booking status to `paid`.

A declined payment leaves the booking in `pending` status.

## 11. Cancel a Booking

POST /api/bookings/:reference/cancel

Example:

```bash
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/cancel \
  -H "x-user-id: user-123"
```

Only the booking owner can cancel a booking.

At this stage, only unpaid bookings can be cancelled.

## Error Responses

Errors use a consistent JSON structure:

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Event not found"
  }
}
```

Common HTTP status codes:

| Status | Meaning                            |
| ------ | ---------------------------------- |
| 200    | Request successful                 |
| 201    | Resource created                   |
| 400    | Invalid request                    |
| 401    | Authentication information missing |
| 403    | Action not permitted               |
| 404    | Resource not found                 |
| 409    | Invalid state or conflict          |
| 500    | Unexpected server error            |

## Architecture

The API follows a layered architecture:

1. HTTP routes receive requests and return responses.
2. Services coordinate application operations.
3. Repositories provide access to stored data.
4. Domain functions enforce business rules.
5. The mock payment gateway simulates payment processing.

The current repository stores data in memory. Data is lost when the server restarts.
