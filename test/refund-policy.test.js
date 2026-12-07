import test from "node:test";
import assert from "node:assert/strict";
import { calculateRefund } from "../src/domain/refundPolicy.js";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2027-01-01T12:00:00.000Z");
const startsAt = (offset) => new Date(now + offset).toISOString();

test("refunds 100% exactly 7 days before the event", () => {
  assert.equal(
    calculateRefund({
      amountCents: 1001,
      startsAt: startsAt(7 * DAY),
      now,
    }),
    1001,
  );
});

test("refunds 50% at 6 days and 23 hours before the event", () => {
  assert.equal(
    calculateRefund({
      amountCents: 1001,
      startsAt: startsAt(6 * DAY + 23 * 60 * 60 * 1000),
      now,
    }),
    500,
  );
});

test("refunds 50% exactly 2 days before the event", () => {
  assert.equal(
    calculateRefund({
      amountCents: 1001,
      startsAt: startsAt(2 * DAY),
      now,
    }),
    500,
  );
});

test("refunds 0% at 1 day and 23 hours before the event", () => {
  assert.equal(
    calculateRefund({
      amountCents: 1001,
      startsAt: startsAt(1 * DAY + 23 * 60 * 60 * 1000),
      now,
    }),
    0,
  );
});

test("rejects cancellation after the event has started", () => {
  assert.throws(
    () =>
      calculateRefund({
        amountCents: 1000,
        startsAt: startsAt(0),
        now,
      }),
    { code: "EVENT_STARTED" },
  );
});
