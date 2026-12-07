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

export function createSqliteRepository(database = createDatabase()) {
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
      (id, reference, tier_id, customer, quantity, total_cents, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    booking.id,
    booking.reference,
    booking.tierId,
    booking.customer,
    booking.quantity,
    booking.totalCents,
    booking.status,
  );

  return booking;
});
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

    async listBookingsByCustomer(userId) {
      const rows = db
        .prepare("SELECT * FROM bookings WHERE customer = ?")
        .all(userId);

      return rows.map(mapBooking);
    },

    async cancelBooking(bookingId) {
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

    const result = db.prepare(`
      UPDATE bookings
      SET status = 'cancelled'
      WHERE id = ? AND status = ?
    `).run(bookingId, booking.status);

    if (result.changes === 0) {
      throw new DomainError(
        "ALREADY_CANCELLED",
        "Booking has already been cancelled",
      );
    }

    db.prepare(`
      UPDATE ticket_tiers
      SET sold = sold - ?
      WHERE id = ?
    `).run(booking.quantity, booking.tierId);

    return {
      ...booking,
      status: "cancelled",
    };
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
