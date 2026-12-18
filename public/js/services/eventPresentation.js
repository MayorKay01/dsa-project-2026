// Presentation helpers for the Event Details page.
// These functions map API fields to display values without inventing event data.

const COVER_FIELDS = ["imageUrl", "coverImageUrl", "coverUrl", "image", "bannerUrl"];

function readString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// Accepts "Name" or { name: "Name" }.
function readName(value) {
  return readString(value) ?? readString(value?.name);
}

export function getCoverUrl(event) {
  for (const field of COVER_FIELDS) {
    const raw = readString(event?.[field]);
    if (!raw) continue;

    try {
      const url = new URL(raw, window.location.href);
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch {
      // Ignore invalid URLs and try the next field.
    }
  }

  return null;
}

export function getCategory(event) {
  return readName(event?.category) ?? readName(event?.categoryName);
}

export function getOrganizerName(event) {
  return (
    readName(event?.organizer) ??
    readName(event?.organizerName) ??
    readName(event?.organiserName)
  );
}

// Uses the viewer's time zone and includes its abbreviation.
export function getWhen(event) {
  const date = new Date(event?.startsAt);
  if (Number.isNaN(date.getTime())) return null;

  const format = (options) => new Intl.DateTimeFormat("en-NG", options).format(date);

  return {
    month: format({ month: "short" }),
    day: format({ day: "numeric" }),
    longDate: format({
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    time: format({ hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  };
}

// Low inventory is a presentation status only; booking rules remain in event.js.
export function getTierState(tier) {
  const available = Math.max(0, tier.capacity - tier.sold);
  const soldPercent =
    tier.capacity > 0
      ? Math.min(100, Math.round((tier.sold / tier.capacity) * 100))
      : 100;

  let status = "available";
  if (available === 0) status = "sold-out";
  else if (available <= 5 || available / tier.capacity <= 0.1) status = "low";

  return { available, soldPercent, status };
}

// Lowest currently available tier, or the lowest tier if all are sold out.
export function getStartingPrice(tiers) {
  const onSale = tiers.filter((tier) => tier.capacity - tier.sold > 0);
  const pool = onSale.length > 0 ? onSale : tiers;

  if (pool.length === 0) return null;
  return Math.min(...pool.map((tier) => tier.priceCents));
}
