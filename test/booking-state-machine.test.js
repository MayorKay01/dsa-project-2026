import test from "node:test";
import assert from "node:assert/strict";

import {
  BOOKING_STATES,
  canTransition,
  assertTransition,
} from "../src/domain/bookingStateMachine.js";

import { DomainError } from "../src/domain/errors.js";

const allowedTransitions = [
  ["pending", "paid"],
  ["pending", "cancelled"],
  ["paid", "checked_in"],
  ["paid", "refunded"],
  ["paid", "cancelled"],
];

test("allows every valid booking transition", () => {
  for (const [from, to] of allowedTransitions) {
    assert.equal(canTransition(from, to), true);
    assert.equal(assertTransition(from, to), true);
  }
});

test("rejects every invalid booking transition", () => {
  for (const from of BOOKING_STATES) {
    for (const to of BOOKING_STATES) {
      const isAllowed = allowedTransitions.some(
        ([allowedFrom, allowedTo]) => allowedFrom === from && allowedTo === to,
      );

      if (!isAllowed) {
        assert.equal(canTransition(from, to), false);

        assert.throws(
          () => assertTransition(from, to),
          (error) =>
            error instanceof DomainError && error.code === "INVALID_TRANSITION",
        );
      }
    }
  }
});

test("rejects unknown booking states", () => {
  assert.equal(canTransition("unknown", "paid"), false);

  assert.throws(() => assertTransition("unknown", "paid"), {
    code: "INVALID_TRANSITION",
  });
});
