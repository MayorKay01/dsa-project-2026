import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { Router } from "../src/http/router.js";
import { createApp } from "../src/http/app.js";

test("router matches a route with dynamic parameters", () => {
  const router = new Router();

  router.get("/api/events/:id", () => {});

  const result = router.match("GET", "/api/events/event-123");

  assert.ok(result);
  assert.deepEqual(result.params, { id: "event-123" });
});

test("router rejects a request with the wrong method", () => {
  const router = new Router();

  router.get("/api/events", () => {});

  assert.equal(router.match("POST", "/api/events"), null);
});

test("GET /health responds with status ok", async () => {
  const server = createServer(createApp());

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/health`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});
