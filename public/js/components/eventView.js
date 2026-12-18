import { el, formatPrice } from "../ui.js";
import {
  getCategory,
  getCoverUrl,
  getOrganizerName,
  getStartingPrice,
  getTierState,
  getWhen,
} from "../services/eventPresentation.js";
import { getAvailableSeats } from "../api.js";

export function renderEventHero(target, event) {
  const when = getWhen(event);
  const cover = el("div", { className: "ev-cover" });
  const art = el("div", { className: "ev-art", attributes: { "aria-hidden": "true" } });
  art.append(
    el("span", { className: "ev-art-ring r1" }),
    el("span", { className: "ev-art-ring r2" }),
    el("span", { className: "ev-art-ring r3" }),
  );
  cover.append(art);

  const coverUrl = getCoverUrl(event);
  if (coverUrl) {
    const image = el("img", {
      className: "ev-cover-img",
      attributes: {
        src: coverUrl,
        alt: event.title ? `${event.title} event cover` : "Event cover",
        loading: "lazy",
      },
    });
    image.addEventListener("error", () => image.remove(), { once: true });
    cover.append(image);
  }
  cover.append(el("div", { className: "ev-scrim", attributes: { "aria-hidden": "true" } }));

  const badges = el("div", { className: "ev-cover-badges" });
  const category = getCategory(event);
  const organizer = getOrganizerName(event);
  if (category) badges.append(el("span", { className: "ev-chip ev-chip-category", text: category }));
  if (organizer) badges.append(el("span", { className: "ev-chip", text: organizer }));
  if (badges.childElementCount) cover.append(badges);

  if (when) {
    const dateTile = el("div", { className: "ev-date-tile", attributes: { "aria-label": when.longDate } });
    dateTile.append(
      el("span", { className: "ev-date-month", text: when.month }),
      el("span", { className: "ev-date-day", text: when.day }),
    );
    cover.append(dateTile);
  }
  if (event.city) cover.append(el("span", { className: "ev-art-city", text: event.city }));

  const heroBody = el("div", { className: "ev-hero-body" });
  heroBody.append(el("h1", { className: "ev-title", text: event.title || "Event details" }));
  const facts = el("dl", { className: "ev-facts" });
  const addFact = (label, value) => {
    if (!value) return;
    const fact = el("div", { className: "ev-fact" });
    fact.append(el("dt", { text: label }), el("dd", { text: value }));
    facts.append(fact);
  };
  addFact("Date", when?.longDate);
  addFact("Time", when?.time);
  addFact("Venue", event.venue);
  addFact("Location", event.city);
  addFact("Tickets available", String(getAvailableSeats(event)));
  heroBody.append(facts);

  const heroActions = el("div", { className: "ev-hero-actions" });
  const startingPrice = getStartingPrice(event.tiers);
  if (startingPrice !== null) {
    const from = el("div", { className: "ev-from" });
    from.append(
      el("span", { className: "ev-from-label", text: "Starting from" }),
      el("span", { className: "ev-from-value", text: formatPrice(startingPrice) }),
    );
    heroActions.append(from);
  }
  heroActions.append(el("a", {
    className: "button button-secondary ev-jump",
    text: "Choose tickets",
    attributes: { href: "#booking-section" },
  }));
  heroBody.append(heroActions);

  const content = el("div", { className: "ev-content" });
  if (typeof event.description === "string" && event.description.trim()) {
    const description = el("section", { className: "ev-section" });
    description.append(
      el("h2", { className: "ev-section-title", text: "About this event" }),
      el("div", { className: "ev-prose" }, [el("p", { text: event.description })]),
    );
    content.append(description);
  }

  const infoRows = [];
  if (category) infoRows.push(["Category", category]);
  if (organizer) infoRows.push(["Presented by", organizer]);
  if (infoRows.length) {
    const info = el("dl", { className: "ev-info" });
    for (const [label, value] of infoRows) {
      const row = el("div", { className: "ev-info-row" });
      row.append(el("dt", { text: label }), el("dd", { text: value }));
      info.append(row);
    }
    const section = el("section", { className: "ev-section" });
    section.append(
      el("h2", { className: "ev-section-title", text: "Event information" }),
      info,
    );
    content.append(section);
  }

  target.append(cover, heroBody);
  if (content.childElementCount) target.append(content);
}

export function renderTierCards(event) {
  const target = document.querySelector("#tier-cards");
  target.replaceChildren();

  for (const [index, tier] of (event.tiers ?? []).entries()) {
    const state = getTierState(tier);
    const card = el("div", { className: `ev-tier-option ev-tier-${state.status}` });
    const radio = el("input", {
      className: "ev-tier-input",
      attributes: {
        id: `event-tier-${index}`,
        type: "radio",
        name: "event-tier-choice",
        value: tier.id,
        "aria-label": `${tier.name}, ${formatPrice(tier.priceCents)}, ${state.available} available`,
      },
    });
    if (index === 0) radio.checked = true;

    const visual = el("div", { className: "ev-tier" });
    const top = el("div", { className: "ev-tier-top" });
    top.append(
      el("span", { className: "ev-tier-name", text: tier.name }),
      el("span", { className: "ev-tier-price", text: formatPrice(tier.priceCents) }),
    );
    const meta = el("div", { className: "ev-tier-meta" });
    meta.append(
      el("span", { text: `${state.available} ${state.available === 1 ? "ticket" : "tickets"} available` }),
      el("span", {
        className: "ev-tier-badge",
        text: state.status === "sold-out" ? "Sold out" : state.status === "low" ? "Low stock" : "Available",
      }),
    );
    const meter = el("span", { className: "ev-meter", attributes: { "aria-hidden": "true" } });
    const fill = el("span", { className: "ev-meter-fill" });
    fill.style.width = `${state.soldPercent}%`;
    meter.append(fill);
    visual.append(top, meta, meter);
    card.append(radio, visual);
    target.append(card);
  }
}
