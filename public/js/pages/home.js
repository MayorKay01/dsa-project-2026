import { listEvents, getAvailableSeats } from "../api.js";
import { el, formatPrice, formatDate } from "../ui.js";

const filtersForm = document.querySelector("#filters-form");
const eventsList = document.querySelector("#events-list");
const resultsCount = document.querySelector("#results-count");
const emptyMessage = document.querySelector("#empty-message");
const errorMessage = document.querySelector("#error-message");

function getFilters() {
  const formData = new FormData(filtersForm);

  return {
    search: formData.get("search").trim(),
    city: formData.get("city"),
    maxPrice:
      formData.get("maxPrice") === ""
        ? ""
        : Number(formData.get("maxPrice")) * 100,
    fromDate: formData.get("fromDate"),
    toDate: formData.get("toDate"),
    sortBy: formData.get("sortBy"),
    onlyAvailable: formData.get("onlyAvailable") === "on",
  };
}

function createEventCard(event) {
  const cheapestPrice = Math.min(...event.tiers.map((tier) => tier.priceCents));

  const availableSeats = getAvailableSeats(event);

  const card = el("article", { className: "event-card" });

  const visual = el("div", { className: "event-visual", attributes: { "aria-hidden": "true" } });
  const visualLabel = el("span", { className: "event-visual-label", text: "EVENTHUB / LIVE" });
  const visualMark = el("span", { className: "event-visual-mark", text: "✳" });
  visual.append(visualLabel, visualMark);

  const eventDate = new Date(event.startsAt);
  const dateBadge = el("div", { className: "event-date-badge" });
  dateBadge.append(
    el("span", { className: "date-month", text: new Intl.DateTimeFormat("en-NG", { month: "short" }).format(eventDate) }),
    el("span", { className: "date-day", text: new Intl.DateTimeFormat("en-NG", { day: "2-digit" }).format(eventDate) }),
  );
  visual.append(dateBadge);

  const content = el("div", { className: "event-card-content" });

  const title = el("h3", {
    text: event.title,
  });

  const description = el("p", {
    text: event.description,
  });

  const location = el("p", {
    className: "event-location",
    text: `${event.venue} · ${event.city}`,
  });

  const date = el("p", {
    text: formatDate(event.startsAt),
  });

  const price = el("p", {
    className: "event-price",
    text: `From ${formatPrice(cheapestPrice)}`,
  });

  const availability = el("p", {
    text: `${availableSeats} tickets available`,
  });

  const detailsLink = el("a", {
    className: "button button-primary",
    text: "View event",
    attributes: {
      href: `./event.html?id=${encodeURIComponent(event.id)}`,
    },
  });

  content.append(
    title,
    description,
    location,
    date,
    price,
    availability,
    detailsLink,
  );

  card.append(visual, content);

  return card;
}

async function loadEvents(filters = {}) {
  eventsList.replaceChildren(el("p", { text: "Loading events..." }));
  resultsCount.textContent = "Loading...";
  emptyMessage.hidden = true;
  errorMessage.hidden = true;

  try {
    const response = await listEvents(filters);
    const events = response.events;

    resultsCount.textContent = `${events.length} event(s) found`;

    if (events.length === 0) {
      emptyMessage.hidden = false;
      return;
    }

    const cards = events.map(createEventCard);
    eventsList.replaceChildren(...cards);
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  }
}

filtersForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadEvents(getFilters());
});

filtersForm.addEventListener("reset", () => {
  setTimeout(() => loadEvents(), 0);
});

loadEvents();
