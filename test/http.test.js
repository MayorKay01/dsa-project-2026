import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { Router } from "../src/http/router.js";
import { createApp } from "../src/http/app.js";

async function withServer(app, run) {
  const server = createServer(app);

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}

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
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  });
});

test("unknown API routes return a JSON 404", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/unknown`);

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: {
        code: "NOT_FOUND",
        message: "API route not found",
      },
    });
  });
});

test("unknown static pages return a JSON 404", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/missing-page.html`);

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: {
        code: "NOT_FOUND",
        message: "Resource not found",
      },
    });
  });
});

test("GET / serves the public index.html file", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/`);

    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/html/);

    const html = await response.text();
    assert.ok(html.length > 0);
  });
});

test("serves browser ES modules with a JavaScript content type", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/js/vendor/qrcode.mjs`);

    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/javascript/);
    assert.match(await response.text(), /export default qrcode/);
  });
});

test("malformed JSON returns a JSON 400 response", async () => {
  await withServer(
    createApp({
      configureRouter(router) {
        router.post("/api/test", (_request, response) => {
          response.writeHead(200);
          response.end("Should not reach this handler");
        });
      },
    }),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/test`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: "{invalid json}",
      });

      assert.equal(response.status, 400);

      assert.deepEqual(await response.json(), {
        error: {
          code: "BAD_JSON",
          message: "Request body contains invalid JSON",
        },
      });
    },
  );
});
