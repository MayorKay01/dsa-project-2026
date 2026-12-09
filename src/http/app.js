import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "./router.js";
import { SECURITY_HEADERS } from "./securityHeaders.js";
import { createRateLimiter } from "../lib/rateLimit.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.resolve(currentDirectory, "../../public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const DEFAULT_RATE_LIMITS = {
  login: { maxRequests: 10, windowMs: 15 * 60 * 1000 },
  checkin: { maxRequests: 60, windowMs: 60 * 1000 },
};

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(data));
}

function getClientIp(request) {
  const address = request.socket?.remoteAddress || "unknown";

  return address.startsWith("::ffff:") ? address.slice(7) : address;
}

function sendRateLimitError(response, retryAfterSeconds) {
  response.writeHead(429, {
    "Content-Type": "application/json; charset=utf-8",
    "Retry-After": String(retryAfterSeconds),
  });
  response.end(
    JSON.stringify({
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please try again later.",
      },
    }),
  );
}

async function readJson(request) {
  let body = "";

  for await (const chunk of request) {
    body += chunk;

    if (body.length > 1_000_000) {
      const error = new Error("Request body is too large");
      error.statusCode = 413;
      error.code = "PAYLOAD_TOO_LARGE";
      throw error;
    }
  }

  if (!body.trim()) {
    return {};
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body contains invalid JSON");
    error.statusCode = 400;
    error.code = "BAD_JSON";
    throw error;
  }
}

async function serveStaticFile(pathname, response) {
  let decodedPath;

  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  const relativePath =
    decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");

  const filePath = path.resolve(publicDirectory, relativePath);

  if (
    filePath !== publicDirectory &&
    !filePath.startsWith(publicDirectory + path.sep)
  ) {
    return false;
  }

  try {
    const file = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[extension] || "application/octet-stream";

    response.writeHead(200, {
      "Content-Type": contentType,
    });
    response.end(file);

    return true;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      return false;
    }

    throw error;
  }
}

export function createApp({ configureRouter, rateLimits = {} } = {}) {
  const router = new Router();
  const loginRateLimit = createRateLimiter({
    ...DEFAULT_RATE_LIMITS.login,
    ...rateLimits.login,
  });
  const checkinRateLimit = createRateLimiter({
    ...DEFAULT_RATE_LIMITS.checkin,
    ...rateLimits.checkin,
  });

  router.get("/health", (_request, response) => {
    sendJson(response, 200, { status: "ok" });
  });

  configureRouter?.(router);

  return async function app(request, response) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.setHeader(name, value);
    }

    try {
      let requestUrl;

      try {
        requestUrl = new URL(
          request.url,
          `http://${request.headers.host || "localhost"}`,
        );
      } catch {
        const error = new Error("Request URL is invalid");
        error.statusCode = 400;
        error.code = "BAD_REQUEST";
        throw error;
      }
      const pathname = requestUrl.pathname;
      const rateLimiter =
        request.method === "POST" && pathname === "/api/auth/login"
          ? loginRateLimit
          : request.method === "POST" && pathname === "/api/checkin"
            ? checkinRateLimit
            : null;

      if (rateLimiter) {
        const result = rateLimiter(getClientIp(request));

        if (result.limited) {
          sendRateLimitError(response, result.retryAfterSeconds);
          return;
        }
      }

      const matchedRoute = router.match(request.method, pathname);

      if (matchedRoute) {
        request.params = matchedRoute.params;

        if (["POST", "PUT", "PATCH"].includes(request.method)) {
          request.body = await readJson(request);
        } else {
          request.body = {};
        }

        await matchedRoute.handler(request, response);
        return;
      }
      if (pathname === "/api" || pathname.startsWith("/api/")) {
        sendJson(response, 404, {
          error: {
            code: "NOT_FOUND",
            message: "API route not found",
          },
        });
        return;
      }

      const served = await serveStaticFile(pathname, response);

      if (!served) {
        sendJson(response, 404, {
          error: {
            code: "NOT_FOUND",
            message: "Resource not found",
          },
        });
      }
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      const statusCode = error.statusCode || 500;

      sendJson(response, statusCode, {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            statusCode === 500
              ? "An unexpected server error occurred"
              : error.message,
        },
      });
    }
  };
}
