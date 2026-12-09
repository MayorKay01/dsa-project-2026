import { config } from "../config.js";
import { createClock } from "../lib/clock.js";
import { createDatabase } from "../db/connection.js";
import { newId, newReference } from "../domain/ids.js";
import { DomainError } from "../domain/errors.js";
import { assertTransition } from "../domain/bookingStateMachine.js";

function mapEvent(row) {
  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status,
    organizerId: row.organizer_id ?? null,
    tierIds: [],
  };
}

function mapTier(row) {
  if (!row) return null;

  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };
}

function mapWaitlistEntry(row) {
  if (!row) return null;

  return {
    id: row.id,
    tierId: row.tier_id,
    userId: row.user_id,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
    offerExpiresAt: row.offer_expires_at,
    handoffStatus: row.handoff_status,
  };
}

function mapBooking(row) {
  if (!row) return null;

  return {
    id: row.id,
    reference: row.reference,
    tierId: row.tier_id,
    customer: row.customer,
    quantity: row.quantity,
    totalCents: row.total_cents,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    refundCents: row.refund_cents,
    refundReference: row.refund_reference,
    refundStatus: row.refund_status,
    cancelledAt: row.cancelled_at,
    checkedInAt: row.checked_in_at,
    cancellationReason: row.cancellation_reason,
    waitlistHandoffStatus: row.waitlist_handoff_status,
  };
}

function mapUser(row) {
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

function withTransaction(db, operation) {
  db.exec("BEGIN IMMEDIATE");

  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Preserve the original error.
    }

    throw error;
  }
}

export function createSqliteRepository(
  database = createDatabase(),
  { clock = createClock(), bookingHoldMs = config.bookingHoldMs } = {},
) {
  const db = database;

  return {
    async createUser({ name, email, passwordHash, role = "attendee" }) {
      const user = {
        id: newId(),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        passwordHash,
        role,
      };

      try {
        db.prepare(
          `
      INSERT INTO users (id, name, email, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
      `,
        ).run(user.id, user.name, user.email, user.passwordHash, user.role);
      } catch (error) {
        if (error.code === "ERR_SQLITE_CONSTRAINT_UNIQUE") {
          throw new DomainError("EMAIL_TAKEN", "Email is already registered");
        }

        throw error;
      }

      return user;
    },

    async getUserByEmail(email) {
      const row = db
        .prepare("SELECT * FROM users WHERE email = ?")
        .get(email.trim().toLowerCase());

      return mapUser(row);
    },

    async getUserById(userId) {
      const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);

      return mapUser(row);
    },
    async createEvent(input = {}, organizerId = null) {
      const { title, city, venue = "", startsAt } = input;

      if (
        typeof title !== "string" ||
        !title.trim() ||
        typeof city !== "string" ||
        !city.trim()
      ) {
        throw new DomainError("VALIDATION", "Title and city are required");
      }

      if (typeof startsAt !== "string" || !startsAt.trim()) {
        throw new DomainError("VALIDATION", "Event date is required");
      }

      if (typeof venue !== "string") {
        throw new DomainError("VALIDATION", "Venue must be a string");
      }

      const event = {
        id: newId(),
        title: title.trim(),
        city: city.trim(),
        venue: venue.trim(),
        startsAt,
        status: "draft",
        organizerId,
        tierIds: [],
      };

      db.prepare(
        `
INSERT INTO events (id, title, city, venue, starts_at, status, organizer_id)
VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
      ).run(
        event.id,
        event.title,
        event.city,
        event.venue,
        event.startsAt,
        event.status,
        organizerId,
      );

      return event;
    },

    async getEventById(eventId) {
      const row = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);

      if (!row) return null;

      const event = mapEvent(row);

      const tiers = db
        .prepare("SELECT * FROM ticket_tiers WHERE event_id = ?")
        .all(eventId)
        .map(mapTier);

      event.tierIds = tiers.map((tier) => tier.id);
      event.tiers = tiers.map((tier) => ({
        id: tier.id,
        name: tier.name,
        priceCents: tier.priceCents,
        capacity: tier.capacity,
        sold: tier.sold,
      }));

      return event;
    },

    async addTier(eventId, input = {}, organizerId = null) {
      const event = await this.getEventById(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      const { name, priceCents, capacity } = input;

      if (typeof name !== "string" || !name.trim()) {
        throw new DomainError("VALIDATION", "Tier name is required");
      }

      if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
        throw new DomainError("VALIDATION", "Price must be a whole number");
      }

      if (!Number.isSafeInteger(capacity) || capacity < 1) {
        throw new DomainError(
          "VALIDATION",
          "Capacity must be a positive integer",
        );
      }

      const tier = {
        id: newId(),
        eventId,
        name: name.trim(),
        priceCents,
        capacity,
        sold: 0,
      };

      db.prepare(
        `
        INSERT INTO ticket_tiers
          (id, event_id, name, price_cents, capacity, sold)
        VALUES (?, ?, ?, ?, ?, ?)
        `,
      ).run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold,
      );

      return tier;
    },

    async getTierById(tierId) {
      const row = db
        .prepare("SELECT * FROM ticket_tiers WHERE id = ?")
        .get(tierId);

      return mapTier(row);
    },

    async publishEvent(eventId, organizerId = null) {
      const event = await this.getEventById(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      if (event.tierIds.length === 0) {
        throw new DomainError(
          "INVALID_STATE",
          "An event needs at least one ticket tier before publishing",
        );
      }

      db.prepare("UPDATE events SET status = 'published' WHERE id = ?").run(
        eventId,
      );

      event.status = "published";

      return event;
    },

    async unpublishEvent(eventId, organizerId = null) {
      const event = await this.getEventById(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      db.prepare("UPDATE events SET status = 'draft' WHERE id = ?").run(
        eventId,
      );

      event.status = "draft";

      return event;
    },

    async listEvents({ publishedOnly = true } = {}) {
      const query = publishedOnly
        ? "SELECT * FROM events WHERE status = 'published'"
        : "SELECT * FROM events";

      const events = db.prepare(query).all();

      return events.map((row) => {
        const tiers = db
          .prepare("SELECT * FROM ticket_tiers WHERE event_id = ?")
          .all(row.id)
          .map(mapTier);

        return {
          id: row.id,
          title: row.title,
          city: row.city,
          venue: row.venue,
          startsAt: row.starts_at,
          status: row.status,
          tiers: tiers.map((tier) => ({
            id: tier.id,
            name: tier.name,
            priceCents: tier.priceCents,
            capacity: tier.capacity,
            sold: tier.sold,
          })),
          availableSeats: tiers.reduce(
            (total, tier) => total + tier.capacity - tier.sold,
            0,
          ),
        };
      });
    },

    async listEventsByOrganizer(organizerId) {
      const events = db
        .prepare("SELECT * FROM events WHERE organizer_id = ?")
        .all(organizerId);

      return events.map((row) => {
        const tiers = db
          .prepare("SELECT * FROM ticket_tiers WHERE event_id = ?")
          .all(row.id)
          .map(mapTier);

        return {
          id: row.id,
          title: row.title,
          city: row.city,
          venue: row.venue,
          startsAt: row.starts_at,
          status: row.status,
          tiers: tiers.map((tier) => ({
            id: tier.id,
            name: tier.name,
            priceCents: tier.priceCents,
            capacity: tier.capacity,
            sold: tier.sold,
          })),
          availableSeats: tiers.reduce(
            (total, tier) => total + tier.capacity - tier.sold,
            0,
          ),
        };
      });
    },

    async bookTickets(tierId, quantity, customer) {
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError(
          "VALIDATION",
          "Quantity must be between 1 and 10",
        );
      }

      if (typeof customer !== "string" || !customer.trim()) {
        throw new DomainError("VALIDATION", "Customer is required");
      }

      const tier = await this.getTierById(tierId);

      if (!tier) {
        throw new DomainError("NOT_FOUND", "Ticket tier not found");
      }

      const event = await this.getEventById(tier.eventId);

      if (event.status !== "published") {
        throw new DomainError("INVALID_STATE", "Event is not published");
      }

      const booking = {
        id: newId(),
        reference: newReference(),
        tierId,
        customer: customer.trim(),
        quantity,
        totalCents: tier.priceCents * quantity,
        status: "pending",
        createdAt: clock.now(),
        expiresAt: clock.now() + bookingHoldMs,
      };

      return withTransaction(db, () => {
        const result = db
          .prepare(
            `
      UPDATE ticket_tiers
      SET sold = sold + ?
      WHERE id = ?
      AND sold + ? <= capacity
      `,
          )
          .run(quantity, tierId, quantity);

        if (result.changes === 0) {
          throw new DomainError("SOLD_OUT", "Not enough tickets available");
        }

        db.prepare(
          `
  INSERT INTO bookings
    (
      id,
      reference,
      tier_id,
      customer,
      quantity,
      total_cents,
      status,
      created_at,
      expires_at
    )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
        ).run(
          booking.id,
          booking.reference,
          booking.tierId,
          booking.customer,
          booking.quantity,
          booking.totalCents,
          booking.status,
          booking.createdAt,
          booking.expiresAt,
        );
        return booking;
      });
    },

    async createBookingFromReservedSeats(tierId, quantity, customer) {
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError(
          "VALIDATION",
          "Quantity must be between 1 and 10",
        );
      }

      if (typeof customer !== "string" || !customer.trim()) {
        throw new DomainError("VALIDATION", "Customer is required");
      }

      const tier = await this.getTierById(tierId);

      if (!tier) {
        throw new DomainError("NOT_FOUND", "Ticket tier not found");
      }

      const event = await this.getEventById(tier.eventId);

      if (!event || event.status !== "published") {
        throw new DomainError("INVALID_STATE", "Event is not published");
      }

      const booking = {
        id: newId(),
        reference: newReference(),
        tierId,
        customer: customer.trim(),
        quantity,
        totalCents: tier.priceCents * quantity,
        status: "pending",
        createdAt: clock.now(),
        expiresAt: clock.now() + bookingHoldMs,
      };

      return withTransaction(db, () => {
        db.prepare(
          `
          INSERT INTO bookings (
            id, reference, tier_id, customer, quantity,
            total_cents, status, created_at, expires_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          booking.id,
          booking.reference,
          booking.tierId,
          booking.customer,
          booking.quantity,
          booking.totalCents,
          booking.status,
          booking.createdAt,
          booking.expiresAt,
        );

        return booking;
      });
    },

    async acceptWaitlistOffer(entryId, userId, now) {
      return withTransaction(db, () => {
        const entry = mapWaitlistEntry(
          db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(entryId),
        );

        if (
          !entry ||
          entry.userId !== userId ||
          entry.status !== "offered" ||
          !Number.isFinite(entry.offerExpiresAt) ||
          now >= entry.offerExpiresAt
        ) {
          return null;
        }

        const tier = mapTier(
          db.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(entry.tierId),
        );
        const event = tier
          ? mapEvent(
              db
                .prepare("SELECT * FROM events WHERE id = ?")
                .get(tier.eventId),
            )
          : null;

        if (!tier || !event) {
          throw new DomainError("NOT_FOUND", "Ticket tier not found");
        }

        if (event.status !== "published") {
          throw new DomainError("INVALID_STATE", "Event is not published");
        }

        const claim = db
          .prepare(
            `
            UPDATE waitlist_entries
            SET status = 'accepted', offer_expires_at = NULL
            WHERE id = ?
              AND user_id = ?
              AND status = 'offered'
              AND offer_expires_at > ?
          `,
          )
          .run(entryId, userId, now);

        if (claim.changes !== 1) {
          return null;
        }

        const createdAt = clock.now();
        const booking = {
          id: newId(),
          reference: newReference(),
          tierId: entry.tierId,
          customer: userId,
          quantity: entry.quantity,
          totalCents: tier.priceCents * entry.quantity,
          status: "pending",
          createdAt,
          expiresAt: createdAt + bookingHoldMs,
        };

        db.prepare(
          `
          INSERT INTO bookings (
            id, reference, tier_id, customer, quantity,
            total_cents, status, created_at, expires_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          booking.id,
          booking.reference,
          booking.tierId,
          booking.customer,
          booking.quantity,
          booking.totalCents,
          booking.status,
          booking.createdAt,
          booking.expiresAt,
        );

        return booking;
      });
    },

    async expireWaitlistOffer(id, now) {
      return withTransaction(db, () => {
        const entry = mapWaitlistEntry(
          db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
        );

        if (
          !entry ||
          entry.status !== "offered" ||
          now < entry.offerExpiresAt
        ) {
          return null;
        }

        const expiration = db
          .prepare(
            `
            UPDATE waitlist_entries
              SET status = 'expired',
                  offer_expires_at = NULL,
                  handoff_status = 'pending'
            WHERE id = ?
              AND status = 'offered'
              AND offer_expires_at <= ?
          `,
          )
          .run(id, now);

        if (expiration.changes !== 1) {
          return null;
        }

        const release = db
          .prepare(
            `
            UPDATE ticket_tiers
            SET sold = sold - ?
            WHERE id = ? AND sold >= ?
          `,
          )
          .run(entry.quantity, entry.tierId, entry.quantity);

        if (release.changes !== 1) {
          throw new DomainError(
            "INVALID_STATE",
            "Cannot release an unreserved waitlist offer",
          );
        }

        return mapWaitlistEntry(
          db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
        );
      });
    },

    async listPendingOfferHandoffs() {
      const rows = db
        .prepare(
          `
          SELECT * FROM waitlist_entries
          WHERE status = 'expired'
            AND handoff_status = 'pending'
          ORDER BY created_at ASC, id ASC
        `,
        )
        .all();

      return rows.map(mapWaitlistEntry);
    },

    async markOfferHandoffComplete(entryId) {
      const result = db
        .prepare(
          `
          UPDATE waitlist_entries
          SET handoff_status = 'completed'
          WHERE id = ?
            AND status = 'expired'
            AND handoff_status = 'pending'
        `,
        )
        .run(entryId);

      if (result.changes !== 1) {
        return null;
      }

      return mapWaitlistEntry(
        db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(entryId),
      );
    },

    async getBookingById(bookingId) {
      const row = db
        .prepare("SELECT * FROM bookings WHERE id = ?")
        .get(bookingId);

      return mapBooking(row);
    },

    async getBookingByReference(reference) {
      const row = db
        .prepare("SELECT * FROM bookings WHERE reference = ?")
        .get(reference);

      return mapBooking(row);
    },

    async checkInBooking(reference, eventId, checkedInAt) {
      const result = db
        .prepare(
          `
          UPDATE bookings
          SET checked_in_at = ?
          WHERE reference = ?
            AND status = 'paid'
            AND cancelled_at IS NULL
            AND refund_status NOT IN ('pending', 'succeeded')
            AND checked_in_at IS NULL
            AND tier_id IN (
              SELECT id FROM ticket_tiers WHERE event_id = ?
            )
        `,
        )
        .run(checkedInAt, reference, eventId);

      if (result.changes === 1) {
        return { checkedIn: true, checkedInAt };
      }

      const booking = db
        .prepare("SELECT checked_in_at FROM bookings WHERE reference = ?")
        .get(reference);

      return {
        checkedIn: false,
        checkedInAt: booking?.checked_in_at ?? null,
      };
    },

    async listBookingsByCustomer(userId) {
      const rows = db
        .prepare("SELECT * FROM bookings WHERE customer = ?")
        .all(userId);

      return rows.map(mapBooking);
    },

    async listExpiredPendingBookings(now) {
      const rows = db
        .prepare(
          `
          SELECT * FROM bookings
          WHERE status = 'pending'
            AND expires_at <= ?
          ORDER BY expires_at ASC
        `,
        )
        .all(now);

      return rows.map(mapBooking);
    },

    async listPendingWaitlistHandoffs() {
      const rows = db
        .prepare(
          `
          SELECT * FROM bookings
          WHERE status = 'cancelled'
            AND waitlist_handoff_status = 'pending'
          ORDER BY cancelled_at ASC, id ASC
        `,
        )
        .all();

      return rows.map(mapBooking);
    },

    async cancelBooking(
      bookingId,
      {
        refundCents = null,
        cancellationReason = null,
        cancelledAt = Date.now(),
      } = {},
    ) {
      return withTransaction(db, () => {
        const booking = mapBooking(
          db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId),
        );

        if (!booking) {
          throw new DomainError("NOT_FOUND", "Booking not found");
        }

        if (booking.status === "cancelled") {
          throw new DomainError(
            "ALREADY_CANCELLED",
            "Booking has already been cancelled",
          );
        }

        assertTransition(booking.status, "cancelled");

        const refundStatus =
          Number.isSafeInteger(refundCents) && refundCents > 0
            ? "pending"
            : "not_required";

        const result = db
          .prepare(
            `
        UPDATE bookings
        SET status = 'cancelled',
            refund_cents = ?,
            refund_status = ?,
            cancelled_at = ?,
            cancellation_reason = ?,
            waitlist_handoff_status = 'pending'
        WHERE id = ? AND status = ?
      `,
          )
          .run(
            refundCents,
            refundStatus,
            cancelledAt,
            cancellationReason,
            bookingId,
            booking.status,
          );

        if (result.changes !== 1) {
          throw new DomainError(
            "ALREADY_CANCELLED",
            "Booking has already been cancelled",
          );
        }

        db.prepare(
          `
      UPDATE ticket_tiers
      SET sold = sold - ?
      WHERE id = ?
    `,
        ).run(booking.quantity, booking.tierId);

        return {
          ...booking,
          status: "cancelled",
          refundCents,
          refundStatus,
          cancelledAt,
          cancellationReason,
          waitlistHandoffStatus: "pending",
        };
      });
    },

    async markWaitlistHandoffComplete(bookingId) {
      const result = db
        .prepare(
            `
            UPDATE bookings
            SET waitlist_handoff_status = 'completed'
            WHERE id = ?
              AND status = 'cancelled'
              AND waitlist_handoff_status = 'pending'
        `,
        )
        .run(bookingId);

      if (result.changes !== 1) {
        return null;
      }

      return this.getBookingById(bookingId);
    },

    async updateRefundStatus(bookingId, { status, reference = null }) {
      if (!["succeeded", "failed"].includes(status)) {
        throw new DomainError("VALIDATION", "Invalid refund status");
      }

      const result = db
        .prepare(
          `
    UPDATE bookings
    SET refund_status = ?,
        refund_reference = ?
    WHERE id = ?
      AND status = 'cancelled'
      AND refund_status = 'pending'
  `,
        )
        .run(status, reference, bookingId);

      if (result.changes !== 1) {
        throw new DomainError(
            "INVALID_STATE",
            "Refund is not pending or has already been processed",
        );
      }

      return mapBooking(
        db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId),
      );
    },

    async reserveSeats(tierId, quantity) {
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new DomainError("VALIDATION", "Invalid seat quantity");
      }

      const result = db
        .prepare(
          `
          UPDATE ticket_tiers
          SET sold = sold + ?
          WHERE id = ?
            AND sold + ? <= capacity
        `,
        )
        .run(quantity, tierId, quantity);

      if (result.changes !== 1) {
        throw new DomainError(
          "SOLD_OUT",
          "Not enough seats available for this offer",
        );
      }

      return this.getTierById(tierId);
    },

    async releaseSeats(tierId, quantity) {
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new DomainError("VALIDATION", "Invalid seat quantity");
      }

      const result = db
        .prepare(
          `
          UPDATE ticket_tiers
          SET sold = sold - ?
          WHERE id = ?
            AND sold >= ?
        `,
        )
        .run(quantity, tierId, quantity);

      if (result.changes !== 1) {
        throw new DomainError(
          "INVALID_STATE",
          "Cannot release more seats than are reserved",
        );
      }

      return this.getTierById(tierId);
    },

    async createWaitlistEntry(entry) {
      const duplicate = db
        .prepare(
          `
          SELECT id FROM waitlist_entries
          WHERE tier_id = ?
            AND user_id = ?
            AND status IN ('waiting', 'offered')
        `,
        )
        .get(entry.tierId, entry.userId);

      if (duplicate) {
        throw new DomainError(
          "ALREADY_ON_WAITLIST",
          "You are already on this waitlist",
        );
      }

      const savedEntry = {
        id: newId(),
        ...entry,
        status: "waiting",
        createdAt: entry.createdAt ?? Date.now(),
        offerExpiresAt: null,
      };

      db.prepare(
        `
        INSERT INTO waitlist_entries (
          id, tier_id, user_id, quantity, status, created_at, offer_expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(
        savedEntry.id,
        savedEntry.tierId,
        savedEntry.userId,
        savedEntry.quantity,
        savedEntry.status,
        savedEntry.createdAt,
        savedEntry.offerExpiresAt,
      );

      return savedEntry;
    },

    async listWaitlistEntries(tierId, statuses = ["waiting", "offered"]) {
      if (!statuses.length) return [];

      const placeholders = statuses.map(() => "?").join(", ");

      const rows = db
        .prepare(
          `
        SELECT * FROM waitlist_entries
        WHERE tier_id = ?
          AND status IN (${placeholders})
        ORDER BY created_at ASC, rowid ASC
      `,
        )
        .all(tierId, ...statuses);

      return rows.map(mapWaitlistEntry);
    },

    async listAllWaitlistEntries(statuses = ["waiting", "offered"]) {
      if (!statuses.length) return [];

      const placeholders = statuses.map(() => "?").join(", ");

      const rows = db
        .prepare(
          `
          SELECT * FROM waitlist_entries
          WHERE status IN (${placeholders})
          ORDER BY created_at ASC, rowid ASC
        `,
        )
        .all(...statuses);

      return rows.map(mapWaitlistEntry);
    },

    async listWaitlistEntriesByUser(userId, statuses = ["waiting", "offered"]) {
      if (!statuses.length) return [];

      const placeholders = statuses.map(() => "?").join(", ");

      const rows = db
        .prepare(
          `
      SELECT * FROM waitlist_entries
      WHERE user_id = ?
        AND status IN (${placeholders})
      ORDER BY created_at ASC, rowid ASC
      `,
        )
        .all(userId, ...statuses);

      return rows.map(mapWaitlistEntry);
    },

    async getWaitlistEntryById(id) {
      return mapWaitlistEntry(
        db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
      );
    },

    async updateWaitlistEntry(id, updates, { expectedStatus } = {}) {
      const existing = mapWaitlistEntry(
        db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
      );

      if (!existing) {
        throw new DomainError("NOT_FOUND", "Waitlist entry not found");
      }

      const updated = { ...existing, ...updates };

      const result = db
        .prepare(
          `
          UPDATE waitlist_entries
          SET status = ?, offer_expires_at = ?
          WHERE id = ?
            AND status = ?
        `,
        )
        .run(
          updated.status,
          updated.offerExpiresAt,
          id,
          expectedStatus ?? existing.status,
        );

      if (result.changes === 0) {
        return null;
      }

      return mapWaitlistEntry(
        db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
      );
    },

    async offerWaitlistEntry(id, offerExpiresAt) {
      return withTransaction(db, () => {
        const entry = mapWaitlistEntry(
          db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
        );

        if (!entry || entry.status !== "waiting") {
          return null;
        }

        const reservation = db
          .prepare(
            `
            UPDATE ticket_tiers
            SET sold = sold + ?
            WHERE id = ?
              AND sold + ? <= capacity
          `,
          )
          .run(entry.quantity, entry.tierId, entry.quantity);

        if (reservation.changes !== 1) {
          return null;
        }

        const claim = db
          .prepare(
            `
            UPDATE waitlist_entries
            SET status = 'offered', offer_expires_at = ?
            WHERE id = ? AND status = 'waiting'
          `,
          )
          .run(offerExpiresAt, id);

        if (claim.changes !== 1) {
          const release = db
            .prepare(
              `
              UPDATE ticket_tiers
              SET sold = sold - ?
              WHERE id = ? AND sold >= ?
            `,
            )
            .run(entry.quantity, entry.tierId, entry.quantity);

          if (release.changes !== 1) {
            throw new DomainError(
              "INVALID_STATE",
              "Could not roll back an unclaimed waitlist reservation",
            );
          }

          return null;
        }

        return mapWaitlistEntry(
          db.prepare("SELECT * FROM waitlist_entries WHERE id = ?").get(id),
        );
      });
    },

    async updateBooking(booking) {
      const existingBooking = await this.getBookingById(booking.id);

      if (!existingBooking) {
        throw new DomainError("NOT_FOUND", "Booking not found");
      }

      assertTransition(existingBooking.status, booking.status);

      db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(
        booking.status,
        booking.id,
      );

      return {
        ...existingBooking,
        ...booking,
      };
    },
  };
}
