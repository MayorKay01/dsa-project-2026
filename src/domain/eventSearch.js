import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

function fail(message) {
  throw new DomainError("VALIDATION", message);
}

function parseDate(value, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    fail(`${fieldName} must be a valid date`);
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    fail(`${fieldName} must be a valid date`);
  }

  // Validate date-only values such as 2026-12-05.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      fail(`${fieldName} must be a valid date`);
    }
  }

  return timestamp;
}

function getTiers(event) {
  return Array.isArray(event.tiers) ? event.tiers : [];
}

function getCheapestPrice(event) {
  const tiers = getTiers(event);

  if (tiers.length === 0) return null;

  return Math.min(...tiers.map((tier) => tier.priceCents));
}

function getAvailableSeats(event) {
  return getTiers(event).reduce(
    (total, tier) => total + (tier.capacity - tier.sold),
    0,
  );
}

export function filterEvents(
  summaries,
  { q, city, from, to, maxPriceCents, onlyAvailable = false } = {},
) {
  if (!Array.isArray(summaries)) {
    fail("Events must be an array");
  }

  if (
    maxPriceCents !== undefined &&
    (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)
  ) {
    fail("Maximum price must be a non-negative whole number");
  }

  const fromDate = from === undefined ? null : parseDate(from, "from");
  const toDate = to === undefined ? null : parseDate(to, "to");

  // A date-only "to" value includes the entire day.
  const inclusiveTo =
    toDate === null
      ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(to)
        ? toDate + 24 * 60 * 60 * 1000 - 1
        : toDate;

  const searchText = typeof q === "string" ? q.trim().toLowerCase() : "";

  const selectedCity =
    typeof city === "string" ? city.trim().toLowerCase() : "";

  return summaries.filter((event) => {
    const title = (event.title ?? "").toLowerCase();
    const venue = (event.venue ?? "").toLowerCase();
    const eventCity = (event.city ?? "").toLowerCase();

    if (
      searchText &&
      !title.includes(searchText) &&
      !venue.includes(searchText)
    ) {
      return false;
    }

    if (selectedCity && eventCity !== selectedCity) {
      return false;
    }

    const eventDate = parseDate(event.startsAt, "event date");

    if (fromDate !== null && eventDate < fromDate) return false;
    if (inclusiveTo !== null && eventDate > inclusiveTo) return false;

    if (maxPriceCents !== undefined) {
      const cheapestPrice = getCheapestPrice(event);

      if (cheapestPrice === null || cheapestPrice > maxPriceCents) {
        return false;
      }
    }

    if (onlyAvailable && getAvailableSeats(event) <= 0) {
      return false;
    }

    return true;
  });
}

export function sortEvents(summaries, sortBy = "date") {
  if (!Array.isArray(summaries)) {
    fail("Events must be an array");
  }

  const validOptions = ["date", "price", "availability"];

  if (!validOptions.includes(sortBy)) {
    fail("Unknown sorting option");
  }

  function compareText(a, b) {
    return String(a ?? "").localeCompare(String(b ?? ""));
  }

  function compareEvents(a, b) {
    let result = 0;

    if (sortBy === "date") {
      parseDate(a.startsAt, "event date");
      parseDate(b.startsAt, "event date");

      // Compare calendar dates, not times.
      const dateA = a.startsAt.slice(0, 10);
      const dateB = b.startsAt.slice(0, 10);

      result = dateA.localeCompare(dateB);
    }

    if (sortBy === "price") {
      const priceA = getCheapestPrice(a);
      const priceB = getCheapestPrice(b);

      if (priceA === null && priceB !== null) return 1;
      if (priceA !== null && priceB === null) return -1;

      result = (priceA ?? 0) - (priceB ?? 0);
    }

    if (sortBy === "availability") {
      result = getAvailableSeats(b) - getAvailableSeats(a);
    }

    return result || compareText(a.title, b.title) || compareText(a.id, b.id);
  }

  return mergeSort(summaries, compareEvents);
}

export function searchEvents(summaries, criteria = {}, sortBy = "date") {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
