import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";

import { Router } from "../src/http/router.js";
import { createApp } from "../src/http/app.js";

async function withServer(app, run, listenHost = "127.0.0.1") {
  const server = createServer(app);

  await new Promise((resolve) => {
    server.listen(0, listenHost, resolve);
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

test("security headers are applied to API and static responses", async () => {
  await withServer(createApp(), async (baseUrl) => {
    for (const path of ["/health", "/"]) {
      const response = await fetch(`${baseUrl}${path}`);
      const policy = response.headers.get("content-security-policy");

      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.ok(policy);
      assert.match(policy, /script-src 'self'/);
      assert.match(policy, /style-src 'self'/);
      assert.match(policy, /img-src 'self' data:/);
      assert.doesNotMatch(policy, /unsafe-inline/);
    }
  });
});

test("login and check-in limits are per IP and allow requests within limit", async () => {
  const app = createApp({
    rateLimits: {
      login: { maxRequests: 2, windowMs: 60_000 },
      checkin: { maxRequests: 1, windowMs: 60_000 },
    },
    configureRouter(router) {
      router.post("/api/auth/login", (_request, response) => {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ data: { ok: true } }));
      });
      router.post("/api/checkin", (_request, response) => {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ data: { ok: true } }));
      });
    },
  });

  await withServer(
    app,
    async (baseUrl) => {
      const post = (localAddress, path, headers = {}) =>
        new Promise((resolve, reject) => {
          const url = new URL(`${baseUrl}${path}`);
          const request = httpRequest(
            {
              hostname: url.hostname,
              port: url.port,
              path: url.pathname,
              method: "POST",
              localAddress,
              headers: { "Content-Type": "application/json", ...headers },
            },
            (response) => {
              let body = "";
              response.setEncoding("utf8");
              response.on("data", (chunk) => {
                body += chunk;
              });
              response.on("end", () => {
                resolve({
                  status: response.statusCode,
                  headers: response.headers,
                  async json() {
                    return JSON.parse(body);
                  },
                });
              });
            },
          );
          request.on("error", reject);
          request.end("{}");
        });

      assert.equal(
        (await post("127.0.0.1", "/api/auth/login")).status,
        200,
      );
      assert.equal(
        (await post("127.0.0.1", "/api/auth/login")).status,
        200,
      );

      const limitedLogin = await post("127.0.0.1", "/api/auth/login", {
        "X-Forwarded-For": "127.0.0.2",
      });
      assert.equal(limitedLogin.status, 429);
      assert.equal(limitedLogin.headers["retry-after"], "60");
      assert.deepEqual(await limitedLogin.json(), {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please try again later.",
        },
      });
      assert.equal(
        (await post("127.0.0.2", "/api/auth/login")).status,
        200,
      );

      assert.equal((await post("127.0.0.1", "/api/checkin")).status, 200);
      assert.equal((await post("127.0.0.1", "/api/checkin")).status, 429);
      assert.equal((await post("127.0.0.2", "/api/checkin")).status, 200);
    },
    "0.0.0.0",
  );
});

test("serves browser ES modules with a JavaScript content type", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/js/qr.js`);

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
