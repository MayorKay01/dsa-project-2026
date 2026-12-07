import {
  getEvent,
  createBooking,
  getBookingById,
  pay,
  cancelBooking,
  getAvailableSeats,
} from "../api.js";

import { el, formatPrice, formatDate } from "../ui.js";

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
const paymentMessage = document.querySelector("#payment-message");

const paySuccessButton = document.querySelector("#pay-success");
const cancelButton = document.querySelector("#cancel-booking");

const eventError = document.querySelector("#event-error");

let currentEvent = null;
let currentBooking = null;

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
    el("p", {
      className: "eyebrow",
      text: `${event.city} | ${event.venue}`,
    }),
    el("h1", {
      text: event.title,
    }),
    el("p", {
      text: event.description,
    }),
    el("p", {
      text: formatDate(event.startsAt),
    }),
    el("p", {
      text: `${getAvailableSeats(event)} tickets available in total`,
    }),
  );

  ticketTier.replaceChildren();

  for (const tier of event.tiers) {
    const available = tier.capacity - tier.sold;

    const option = el("option", {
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

async function refreshBookingSummary() {
  const booking = await getBookingById(currentBooking.reference);

  if (!booking) {
    showError(paymentMessage, "Booking could not be found.");
    return;
  }

  currentBooking = booking;

  const tier = currentEvent.tiers.find((item) => item.id === booking.tierId);

  bookingSummary.replaceChildren(
    el("p", {
      text: `Booking reference: ${booking.reference}`,
    }),
    el("p", {
      text: `Ticket type: ${tier.name}`,
    }),
    el("p", {
      text: `Quantity: ${booking.quantity}`,
    }),
    el("p", {
      text: `Status: ${booking.status}`,
    }),
    el("p", {
      className: "event-price",
      text: `Total: ${formatPrice(booking.totalCents)}`,
    }),
  );
}

async function showCheckout(booking) {
  currentBooking = booking;
  bookingSection.hidden = true;
  checkoutSection.hidden = false;
  paymentMessage.textContent = "";

  await refreshBookingSummary();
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
    );

    displayEvent(currentEvent);
    await showCheckout(booking);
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
    await pay(currentBooking.reference);
    await refreshBookingSummary();

    paymentMessage.textContent =
      "Payment successful! Your booking is confirmed.";

    paySuccessButton.disabled = true;
    cancelButton.disabled = true;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
});

cancelButton.addEventListener("click", async () => {
  paymentMessage.textContent = "";

  try {
    await cancelBooking(currentBooking.reference);
    await refreshBookingSummary();

    paymentMessage.textContent = "Your booking has been cancelled.";

    paySuccessButton.disabled = true;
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
    currentEvent = await getEvent(eventId);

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
