import {
  getEventById,
  createBooking,
  getBookingById,
  payBooking,
  cancelBooking,
  getAvailableSeats,
} from "../api.js";

import { createElement, formatPrice, formatDate } from "../ui.js";

const params = new URLSearchParams(window.location.search);
const eventId = params.get("id");

const eventDetails = document.querySelector("#event-details");
const bookingSection = document.querySelector("#booking-section");
const bookingForm = document.querySelector("#booking-form");
const ticketTier = document.querySelector("#ticket-tier");
const quantityInput = document.querySelector("#quantity");
const availabilityText = document.querySelector("#ticket-availability");
const bookButton = document.querySelector("#book-button");
const bookingError = document.querySelector("#booking-error");

const checkoutSection = document.querySelector("#checkout-section");
const bookingSummary = document.querySelector("#booking-summary");
const countdown = document.querySelector("#countdown");
const paymentMessage = document.querySelector("#payment-message");

const paySuccessButton = document.querySelector("#pay-success");
const payDeclinedButton = document.querySelector("#pay-declined");
const cancelButton = document.querySelector("#cancel-booking");

const eventError = document.querySelector("#event-error");

let currentEvent = null;
let currentBooking = null;
let countdownInterval = null;

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function updateAvailability() {
  const selectedTier = currentEvent.tiers.find(
    (tier) => tier.id === ticketTier.value,
  );

  if (!selectedTier) {
    availabilityText.textContent = "No ticket tier selected.";
    bookButton.disabled = true;
    return;
  }

  const available = selectedTier.capacity - selectedTier.sold;

  availabilityText.textContent = `${available} ticket(s) available`;

  const quantity = Number(quantityInput.value);

  bookButton.disabled =
    available < 1 ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10 ||
    quantity > available;
}

function displayEvent(event) {
  eventDetails.replaceChildren();

  eventDetails.append(
    createElement("p", {
      className: "eyebrow",
      text: `${event.city} | ${event.venue}`,
    }),
    createElement("h1", {
      text: event.title,
    }),
    createElement("p", {
      text: event.description,
    }),
    createElement("p", {
      text: formatDate(event.startsAt),
    }),
    createElement("p", {
      text: `${getAvailableSeats(event)} tickets available in total`,
    }),
  );

  ticketTier.replaceChildren();

  for (const tier of event.tiers) {
    const available = tier.capacity - tier.sold;

    const option = createElement("option", {
      text:
        available === 0
          ? `${tier.name} - Sold out`
          : `${tier.name} - ${formatPrice(tier.priceCents)} (${available} available)`,
      attributes: {
        value: tier.id,
        ...(available === 0 ? { disabled: "" } : {}),
      },
    });

    ticketTier.append(option);
  }

  bookingSection.hidden = false;
  updateAvailability();
}

function startCountdown() {
  clearInterval(countdownInterval);

  function update() {
    const remaining = Math.max(0, currentBooking.expiresAt - Date.now());

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    countdown.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

    if (remaining === 0) {
      clearInterval(countdownInterval);
      paymentMessage.textContent =
        "Your ticket hold has expired. You can no longer pay for this booking.";
      paySuccessButton.disabled = true;
      payDeclinedButton.disabled = true;
      cancelButton.disabled = true;
    }
  }

  update();
  countdownInterval = setInterval(update, 1000);
}

async function refreshBookingSummary() {
  const booking = await getBookingById(currentBooking.id);

  if (!booking) {
    showError(paymentMessage, "Booking could not be found.");
    return;
  }

  currentBooking = booking;

  const tier = currentEvent.tiers.find((item) => item.id === booking.tierId);

  bookingSummary.replaceChildren(
    createElement("p", {
      text: `Booking reference: ${booking.reference}`,
    }),
    createElement("p", {
      text: `Ticket type: ${tier.name}`,
    }),
    createElement("p", {
      text: `Quantity: ${booking.quantity}`,
    }),
    createElement("p", {
      text: `Status: ${booking.status}`,
    }),
    createElement("p", {
      className: "event-price",
      text: `Total: ${formatPrice(tier.priceCents * booking.quantity)}`,
    }),
  );
}

function showCheckout(booking) {
  currentBooking = booking;
  bookingSection.hidden = true;
  checkoutSection.hidden = false;
  paymentMessage.textContent = "";

  refreshBookingSummary();
  startCountdown();
}

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  bookingError.hidden = true;
  bookButton.disabled = true;

  try {
    const booking = await createBooking(
      eventId,
      ticketTier.value,
      Number(quantityInput.value),
      document.querySelector("#customer-name").value,
    );

    displayEvent(currentEvent);
    showCheckout(booking);
  } catch (error) {
    showError(bookingError, error.message);
    updateAvailability();
  }
});

ticketTier.addEventListener("change", updateAvailability);
quantityInput.addEventListener("input", updateAvailability);

paySuccessButton.addEventListener("click", async () => {
  paymentMessage.textContent = "";

  try {
    await payBooking(currentBooking.id, "success");
    clearInterval(countdownInterval);
    await refreshBookingSummary();

    paymentMessage.textContent =
      "Payment successful! Your booking is confirmed.";

    paySuccessButton.disabled = true;
    payDeclinedButton.disabled = true;
    cancelButton.disabled = true;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
});

payDeclinedButton.addEventListener("click", async () => {
  paymentMessage.textContent = "";

  try {
    await payBooking(currentBooking.id, "declined");
  } catch (error) {
    paymentMessage.textContent = error.message;
  }

  await refreshBookingSummary();
});

cancelButton.addEventListener("click", async () => {
  paymentMessage.textContent = "";

  try {
    await cancelBooking(currentBooking.id);
    clearInterval(countdownInterval);
    await refreshBookingSummary();

    paymentMessage.textContent = "Your booking has been cancelled.";

    paySuccessButton.disabled = true;
    payDeclinedButton.disabled = true;
    cancelButton.disabled = true;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
});

async function loadEvent() {
  if (!eventId) {
    showError(eventError, "No event was selected.");
    return;
  }

  try {
    currentEvent = await getEventById(eventId);

    if (!currentEvent || currentEvent.status !== "published") {
      showError(eventError, "This event could not be found.");
      return;
    }

    displayEvent(currentEvent);
  } catch (error) {
    showError(eventError, error.message);
  }
}

loadEvent();
