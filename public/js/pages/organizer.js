import {
  listOrganizerEvents,
  createEvent,
  addTicketTier,
  publishEvent,
  unpublishEvent,
  getCurrentUser,
} from "../api.js";

import { clearSession, getToken } from "../session.js";

const loading = document.querySelector("#organizer-loading");
const errorMessage = document.querySelector("#organizer-error");
const successMessage = document.querySelector("#organizer-success");
const emptyMessage = document.querySelector("#organizer-empty");
const eventsContainer = document.querySelector("#organizer-events");
const eventForm = document.querySelector("#event-form");
const createButton = document.querySelector("#create-event-button");
const logoutButton = document.querySelector("#logout-button");

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
  successMessage.hidden = true;
}

function showSuccess(message) {
  successMessage.textContent = message;
  successMessage.hidden = false;
  errorMessage.hidden = true;
}

function formatPrice(amountCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(amountCents / 100);
}

function createField(labelText, type, name, required = true) {
  const wrapper = document.createElement("label");
  wrapper.textContent = labelText;

  const input = document.createElement("input");
  input.type = type;
  input.name = name;
  input.required = required;

  wrapper.append(input);
  return { wrapper, input };
}

function createEventCard(event) {
  const article = document.createElement("article");
  article.className = "ticket-card";

  const heading = document.createElement("h3");
  heading.textContent = event.title;

  const details = document.createElement("p");
  details.textContent =
    `${event.city} · ${event.venue || "Venue not specified"} · ` +
    `Status: ${event.status}`;

  const seats = document.createElement("p");
  seats.textContent = `Available seats: ${event.availableSeats}`;

  article.append(heading, details, seats);

  const tiersHeading = document.createElement("h4");
  tiersHeading.textContent = "Ticket tiers";
  article.append(tiersHeading);

  if (event.tiers.length === 0) {
    const message = document.createElement("p");
    message.textContent = "No ticket tiers yet.";
    article.append(message);
  } else {
    for (const tier of event.tiers) {
      const paragraph = document.createElement("p");
      paragraph.textContent =
        `${tier.name}: ${formatPrice(tier.priceCents)} · ` +
        `${tier.sold}/${tier.capacity} sold`;
      article.append(paragraph);
    }
  }

  const tierForm = document.createElement("form");
  tierForm.className = "tier-form";

  const tierName = createField("Tier name", "text", "name");
  const tierPrice = createField("Price (NGN)", "number", "price");
  tierPrice.input.min = "0";
  tierPrice.input.step = "0.01";

  const tierCapacity = createField("Ticket capacity", "number", "capacity");
  tierCapacity.input.min = "1";
  tierCapacity.input.step = "1";

  const addTierButton = document.createElement("button");
  addTierButton.type = "submit";
  addTierButton.textContent = "Add ticket tier";

  tierForm.append(
    tierName.wrapper,
    tierPrice.wrapper,
    tierCapacity.wrapper,
    addTierButton,
  );

  tierForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    errorMessage.hidden = true;
    addTierButton.disabled = true;

    try {
      const price = Number(tierPrice.input.value);
      const capacity = Number(tierCapacity.input.value);

      if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100))) {
        throw new Error("Enter a valid ticket price.");
      }

      if (!Number.isSafeInteger(capacity) || capacity < 1) {
        throw new Error("Capacity must be a positive whole number.");
      }

      await addTicketTier(event.id, {
        name: tierName.input.value.trim(),
        priceCents: Math.round(price * 100),
        capacity,
      });

      showSuccess("Ticket tier added successfully.");
      await loadEvents();
    } catch (error) {
      showError(error.message || "Unable to add ticket tier.");
      addTierButton.disabled = false;
    }
  });

  article.append(tierForm);

  const actionButton = document.createElement("button");
  actionButton.type = "button";

  if (event.status === "published") {
    actionButton.textContent = "Unpublish event";
  } else {
    actionButton.textContent = "Publish event";
    actionButton.disabled = event.tiers.length === 0;
  }

  actionButton.addEventListener("click", async () => {
    actionButton.disabled = true;
    errorMessage.hidden = true;

    try {
      if (event.status === "published") {
        await unpublishEvent(event.id);
        showSuccess("Event unpublished successfully.");
      } else {
        await publishEvent(event.id);
        showSuccess("Event published successfully.");
      }

      await loadEvents();
    } catch (error) {
      showError(error.message || "Unable to update event status.");
      actionButton.disabled = false;
    }
  });

  article.append(actionButton);
  return article;
}

async function loadEvents() {
  loading.hidden = false;
  errorMessage.hidden = true;
  emptyMessage.hidden = true;
  eventsContainer.replaceChildren();

  try {
    const events = await listOrganizerEvents();

    loading.hidden = true;

    if (events.length === 0) {
      emptyMessage.hidden = false;
      return;
    }

    for (const event of events) {
      eventsContainer.append(createEventCard(event));
    }
  } catch (error) {
    loading.hidden = true;

    if (error.status === 401) {
      clearSession();
      window.location.href = "./login.html";
      return;
    }

    showError(error.message || "Unable to load your events.");
  }
}

eventForm.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();

  errorMessage.hidden = true;
  successMessage.hidden = true;
  createButton.disabled = true;

  const formData = new FormData(eventForm);

  try {
    const date = new Date(formData.get("startsAt"));

    if (Number.isNaN(date.getTime())) {
      throw new Error("Enter a valid event date.");
    }

    await createEvent({
      title: formData.get("title").trim(),
      city: formData.get("city").trim(),
      venue: formData.get("venue").trim(),
      startsAt: date.toISOString(),
    });

    eventForm.reset();
    showSuccess("Event created successfully. Add a ticket tier before publishing.");
    await loadEvents();
  } catch (error) {
    showError(error.message || "Unable to create event.");
  } finally {
    createButton.disabled = false;
  }
});

logoutButton.addEventListener("click", () => {
  clearSession();
  window.location.href = "./login.html";
});

async function initializeDashboard() {
  if (!getToken()) {
    window.location.href = "./login.html";
    return;
  }

  try {
    const user = await getCurrentUser();

    if (user.role !== "organizer") {
      window.location.href = "./index.html";
      return;
    }

    await loadEvents();
  } catch (error) {
    if (error.status === 401) {
      clearSession();
      window.location.href = "./login.html";
      return;
    }

    loading.hidden = true;
    showError(error.message || "Unable to verify your account.");
  }
}

initializeDashboard();
