import test from "node:test";
import assert from "node:assert/strict";

import qrcode from "../public/js/vendor/qrcode.mjs";
import { signTicketToken } from "../src/lib/ticketToken.js";

process.env.TICKET_SIGNING_SECRET =
  "test-only-ticket-signing-secret-for-qr-tests";

test("vendored browser ESM encoder generates an image for a signed ticket token", () => {
  const token = signTicketToken("ABCD2345");
  const qr = qrcode(0, "M");
  qr.addData(token, "Byte");
  qr.make();

  assert.match(qr.createDataURL(4), /^data:image\/gif;base64,/);
});
