import { listEvents, getAvailableSeats } from "../api.js";
import { createElement, formatPrice, formatDate } from "../ui.js";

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

  const card = createElement("article", {
    className: "event-card",
  });

  const title = createElement("h3", {
    text: event.title,
  });

  const description = createElement("p", {
    text: event.description,
  });

  const location = createElement("p", {
    className: "event-location",
    text: `${event.venue}, ${event.city}`,
  });

  const date = createElement("p", {
    text: formatDate(event.startsAt),
  });

  const price = createElement("p", {
    className: "event-price",
    text: `From ${formatPrice(cheapestPrice)}`,
  });

  const availability = createElement("p", {
    text: `${availableSeats} tickets available`,
  });

  const detailsLink = createElement("a", {
    className: "button button-primary",
    text: "View event",
    attributes: {
      href: `./event.html?id=${encodeURIComponent(event.id)}`,
    },
  });

  card.append(
    title,
    description,
    location,
    date,
    price,
    availability,
    detailsLink,
  );

  return card;
}

async function loadEvents(filters = {}) {
  eventsList.replaceChildren();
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
