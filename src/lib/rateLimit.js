export function createRateLimiter({ maxRequests, windowMs }) {
  if (
    !Number.isSafeInteger(maxRequests) ||
    maxRequests < 1 ||
    !Number.isSafeInteger(windowMs) ||
    windowMs < 1
  ) {
    throw new TypeError("Rate-limit count and window must be positive integers");
  }

  const windows = new Map();

  return function consume(key, now = Date.now()) {
    for (const [clientKey, window] of windows) {
      if (window.resetAt <= now) {
        windows.delete(clientKey);
      }
    }

    let window = windows.get(key);

    if (!window) {
      window = { count: 0, resetAt: now + windowMs };
      windows.set(key, window);
    }

    if (window.count >= maxRequests) {
      return {
        limited: true,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((window.resetAt - now) / 1000),
        ),
      };
    }

    window.count++;
    return { limited: false };
  };
}
