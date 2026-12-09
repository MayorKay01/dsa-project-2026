# Build 9 Security Checklist

This checklist describes protections in the current implementation and notes
the remaining operational limitations.

## Implemented protections

- [x] **Ticket-token signing:** Tokens use HMAC-SHA256 with the dedicated
  `TICKET_SIGNING_SECRET`, separate from the login-token secret. It must be at
  least 32 characters; there is no fallback secret.
- [x] **Ticket-token verification:** The signed payload contains only the
  booking reference and issue time. The verifier validates the token shape,
  reference, and issue time, then compares equal-length signatures with
  Node.js `timingSafeEqual`.
- [x] **QR eligibility and delivery:** Only paid bookings belonging to the
  authenticated attendee receive a token in their booking list. QR images are
  generated locally in the browser; ticket tokens are not sent to an external
  QR service.
- [x] **Staff-only check-in:** `POST /api/checkin` enforces the staff role.
  Public signup cannot assign the staff role.
- [x] **Ticket and event validation:** Check-in rejects invalid tokens,
  unpaid/cancelled bookings, pending or successful refunds, and tickets for a
  different event.
- [x] **Duplicate and concurrent scans:** The first check-in time is stored.
  SQLite uses a single conditional update to claim a ticket, so only one
  simultaneous scan succeeds. Duplicate responses include the original time.
- [x] **Content Security Policy:** The server sends a CSP without
  `unsafe-inline`. Scripts and styles are limited to the same origin; `data:`
  images are allowed for locally generated QR images.
- [x] **Other security headers:** Responses include
  `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
- [x] **Login and check-in rate limits:** Login is limited to 10 attempts per
  15 minutes per IP; check-in is limited to 60 requests per minute per IP.
  Client IPs come from the socket address; `X-Forwarded-For` is not trusted.
- [x] **Trusted staff provisioning:** Public signup rejects the staff role and
  there is no HTTP provisioning endpoint. A trusted operator uses the local
  `npm run provision:staff` command, which requires an interactive terminal,
  an explicit existing SQLite database path, read-only checks of the app's
  core table and column structure, path confirmation, and a hidden password
  prompt. It hashes the password with the app's existing scrypt helper and
  rejects normalized duplicate emails.

## Remaining limitations

- Login bearer tokens are stored in browser `localStorage`. Clearing the
  client session removes the browser copy only; it does not revoke a token
  server-side. A copied token remains usable until it expires.
- Check-in does not currently enforce the event's date or status. A valid,
  otherwise eligible ticket can still be checked in regardless of whether its
  event is in the past or is no longer active.
- The `checked_in_at` migration is covered by a test using an existing
  Build 8-style database fixture, but it has not been run against an actual
  pre-existing Build 8 database file.
- Rate limiting uses process-local fixed windows. Counters reset when the
  server restarts and are not shared across server instances. Requests can
  burst around a window boundary, so short-term traffic may exceed the
  nominal per-window limit.
- There is no staff administration interface or event-to-staff assignment
  model. Event-to-staff assignment is a separate future capstone requirement;
  today, any staff-role account can check in a ticket when given its event ID.
- The staff provisioning command uses the standard database initializer after
  confirming the selected existing application database. If that database is
  behind the current schema, the initializer applies its normal migrations.
- Ticket tokens are signed, not encrypted, and have no embedded expiration.
  The token includes the issue time; check-in additionally relies on current
  booking/refund state and the recorded scan to determine eligibility.
- The check-in page accepts scanner-entered or pasted token text; it does not
  implement camera-based QR decoding.

## Provisioning a staff account

Set `DATABASE_PATH` to the absolute path of the existing server database, then
run `npm run provision:staff` in a terminal. The command displays the resolved
database path and requires the operator to type `yes` before continuing. It
prompts for the staff member's name and email and reads the password with
terminal echo disabled. Passwords are never accepted in command arguments or
printed. The password must contain 8–1024 characters. Email addresses are
trimmed, lowercased, validated, and checked for duplicates. The command
refuses non-interactive use, missing database files, and files missing core
`users`, `events`, `ticket_tiers`, or `bookings` tables or required columns. If
`waitlist_entries` exists, its required base columns are checked too. The
preflight allows known migration-added columns to be absent, and allows older
app databases that predate the waitlist table. Rejected files are checked
read-only and left unchanged. The command uses the normal database initializer
only after confirmation, so pending database migrations can run at that point.
