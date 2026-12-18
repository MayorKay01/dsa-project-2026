import {
  getEvent,
  createBooking,
  getBookingById,
  pay,
  cancelBooking,
  getAvailableSeats,
  joinWaitlist,
  acceptWaitlistOffer,
  listMyWaitlistEntries,
} from "../api.js";

import { el, formatPrice } from "../ui.js";
import { renderEventHero, renderTierCards } from "../components/eventView.js";
import { getToken } from "../session.js";

const params = new URLSearchParams(window.location.search);
const eventId = params.get("id");

const eventDetails = document.querySelector("#event-details");
const bookingSection = document.querySelector("#booking-section");
const bookingForm = document.querySelector("#booking-form");
const ticketTier = document.querySelector("#ticket-tier");
const tierCards = document.querySelector("#tier-cards");
const quantityInput = document.querySelector("#quantity");
const availabilityText = document.querySelector("#ticket-availability");
const bookButton = document.querySelector("#book-button");
const totalAmount = document.querySelector("#ev-total-amount");
const loginNote = document.querySelector("#ev-login-note");
const waitlistButton = document.querySelector("#waitlist-button");
const waitlistMessage = document.querySelector("#waitlist-message");
const waitlistOffersSection = document.querySelector("#waitlist-offers");
const waitlistOffersList = document.querySelector("#waitlist-offers-list");
const bookingError = document.querySelector("#booking-error");

const checkoutSection = document.querySelector("#checkout-section");
const bookingSummary = document.querySelector("#booking-summary");
const refundPreview = document.querySelector("#refund-preview");
const paymentMessage = document.querySelector("#payment-message");

const paySuccessButton = document.querySelector("#pay-success");
const cancelButton = document.querySelector("#cancel-booking");

const eventError = document.querySelector("#event-error");

let currentEvent = null;
let currentBooking = null;
const waitlistCountdownTimers = new Set();

function calculateRefundPreview(amountCents, startsAt) {
  const timeUntilEvent = Date.parse(startsAt) - Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  if (timeUntilEvent <= 0) return 0;
  if (timeUntilEvent >= 7 * oneDay) return amountCents;
  if (timeUntilEvent >= 2 * oneDay) {
    return Math.floor(amountCents * 0.5);
  }

  return 0;
}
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
    waitlistButton.hidden = true;
    totalAmount.textContent = "—";
    return;
  }

  const available = selectedTier.capacity - selectedTier.sold;
  const quantity = Number(quantityInput.value);

  availabilityText.textContent = `${available} ticket(s) available`;
  totalAmount.textContent =
    Number.isInteger(quantity) && quantity > 0
      ? formatPrice(selectedTier.priceCents * quantity)
      : "—";

  const validQuantity =
    Number.isInteger(quantity) && quantity >= 1 && quantity <= 10;

  bookButton.disabled = available < 1 || !validQuantity || quantity > available;

  waitlistButton.hidden = available > 0;
  waitlistButton.disabled = !validQuantity;
}

function displayEvent(event) {
  eventDetails.replaceChildren();
  renderEventHero(eventDetails, event);

  ticketTier.replaceChildren();
  for (const tier of event.tiers) {
    const available = tier.capacity - tier.sold;
    const option = el("option", {
      text:
        available === 0
          ? `${tier.name} - Sold out`
          : `${tier.name} - ${formatPrice(tier.priceCents)} (${available} available)`,
      attributes: { value: tier.id },
    });
    ticketTier.append(option);
  }

  renderTierCards(event);

  for (const radio of tierCards.querySelectorAll(".ev-tier-input")) {
    radio.addEventListener("change", () => {
      ticketTier.value = radio.value;
      updateAvailability();
    });
  }

  bookingSection.hidden = false;
  const panelSkeleton = document.querySelector(".ev-panel-skel");
  if (panelSkeleton) panelSkeleton.hidden = true;
  if (!getToken()) {
    loginNote.hidden = false;
    loginNote.replaceChildren(
      document.createTextNode("Log in to continue with your booking. "),
      el("a", { text: "Log in", attributes: { href: "./login.html" } }),
    );
  } else {
    loginNote.hidden = true;
  }
  updateAvailability();
}

async function refreshBookingSummary() {
  const booking = await getBookingById(currentBooking.reference);

  if (!booking) {
    showError(paymentMessage, "Booking could not be found.");
    return;
  }

  currentBooking = booking;

  const refundCents = calculateRefundPreview(
    booking.totalCents,
    currentEvent.startsAt,
  );

  refundPreview.textContent = `Estimated refund if cancelled now: ${formatPrice(refundCents)}`;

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
    await refreshWaitlistOffers();
  } catch (error) {
    showError(bookingError, error.message);
    updateAvailability();
  }
});

ticketTier.addEventListener("change", () => {
  const selectedRadio = [...tierCards.querySelectorAll(".ev-tier-input")].find(
    (radio) => radio.value === ticketTier.value,
  );
  if (selectedRadio) selectedRadio.checked = true;
  updateAvailability();
});
quantityInput.addEventListener("input", updateAvailability);

bookingSection.querySelectorAll(".ev-step").forEach((button) => {
  button.addEventListener("click", () => {
    const step = Number(button.dataset.step);
    const min = Number(quantityInput.min) || 1;
    const max = Number(quantityInput.max) || 10;
    const current = Number(quantityInput.value) || min;
    quantityInput.value = String(Math.min(max, Math.max(min, current + step)));
    quantityInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
});

waitlistButton.addEventListener("click", async () => {
  waitlistMessage.textContent = "";
  waitlistButton.disabled = true;

  try {
    const entry = await joinWaitlist(
      ticketTier.value,
      Number(quantityInput.value),
    );

    waitlistMessage.textContent = `You joined the waitlist. Your position is ${entry.position}.`;
    await refreshWaitlistOffers();
  } catch (error) {
    waitlistMessage.textContent = error.message;
  } finally {
    updateAvailability();
  }
});

paySuccessButton.addEventListener("click", async () => {
  paymentMessage.textContent = "";

  try {
    await pay(currentBooking.reference);
    await refreshBookingSummary();

    paymentMessage.textContent =
      "Payment successful! Your booking is confirmed.";

    paySuccessButton.disabled = true;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
});

cancelButton.addEventListener("click", async () => {
  const confirmed = window.confirm(
    `${refundPreview.textContent}\n\nAre you sure you want to cancel this booking?`,
  );

  if (!confirmed) return;

  paymentMessage.textContent = "";
  cancelButton.disabled = true;

  try {
    const cancelledBooking = await cancelBooking(currentBooking.reference);
    await refreshBookingSummary();
    const handoffNotice =
      cancelledBooking.waitlistHandoffStatus === "pending"
        ? " The waitlist update is pending and will retry automatically."
        : "";

    if (cancelledBooking.refundStatus === "succeeded") {
      const amount = formatPrice(cancelledBooking.refundCents);
      paymentMessage.textContent = `Your booking was cancelled. A refund of ${amount} was issued.${handoffNotice}`;
      refundPreview.textContent = `Actual refund: ${amount}`;
    } else if (cancelledBooking.refundStatus === "failed") {
      const amount = formatPrice(cancelledBooking.refundCents);
      paymentMessage.textContent = `Your booking was cancelled, but the refund of ${amount} failed. Please contact support.${handoffNotice}`;
      refundPreview.textContent = `Refund failed: ${amount}`;
    } else if (cancelledBooking.refundCents === 0) {
      paymentMessage.textContent =
        `Your booking was cancelled. No refund is due under the policy.${handoffNotice}`;
      refundPreview.textContent = "Actual refund: none";
    } else {
      paymentMessage.textContent = `Your booking has been cancelled.${handoffNotice}`;
    }

    paySuccessButton.disabled = true;
    cancelButton.disabled = true;
  } catch (error) {
    paymentMessage.textContent = error.message;
    cancelButton.disabled = false;
  }
});

function renderWaitlistOffers(entries) {
  for (const timer of waitlistCountdownTimers) {
    clearInterval(timer);
  }
  waitlistCountdownTimers.clear();

  waitlistOffersList.replaceChildren();

  const eventEntries = entries.filter((entry) => {
    const tier = currentEvent.tiers.find((item) => item.id === entry.tierId);
    return tier && ["waiting", "offered"].includes(entry.status);
  });

  waitlistOffersSection.hidden = eventEntries.length === 0;

  for (const entry of eventEntries) {
    const tier = currentEvent.tiers.find((item) => item.id === entry.tierId);
    const container = el("div", { className: "waitlist-offer" });

    const status = el("p", {
      text:
        entry.status === "offered"
          ? `${tier.name}: Your offer is ready!`
          : `${tier.name}: Waiting for available tickets.`,
    });

    container.append(status);

    if (entry.status === "offered") {
      const countdown = el("p", { text: "" });
      const acceptButton = el("button", {
        text: "Accept offer",
        className: "button button-primary",
        attributes: { type: "button" },
      });

      function updateCountdown() {
        const remaining = Math.max(0, entry.offerExpiresAt - Date.now());
        const minutes = Math.floor(remaining / 60000);
        const seconds = Math.floor((remaining % 60000) / 1000);

        countdown.textContent =
          remaining > 0
            ? `Offer expires in ${minutes}:${String(seconds).padStart(2, "0")}`
            : "Offer expired. Refreshing offers...";
        acceptButton.disabled = remaining <= 0;
      }

      updateCountdown();
      const countdownTimer = setInterval(updateCountdown, 1000);
      waitlistCountdownTimers.add(countdownTimer);

      acceptButton.addEventListener("click", async () => {
        acceptButton.disabled = true;

        try {
          await acceptWaitlistOffer(entry.id);
          clearInterval(countdownTimer);
          waitlistMessage.textContent =
            "Offer accepted. Your booking is ready.";
          await refreshWaitlistOffers();
        } catch (error) {
          waitlistMessage.textContent = error.message;
          await refreshWaitlistOffers();
        }
      });

      container.append(countdown, acceptButton);
    }

    waitlistOffersList.append(container);
  }
}

async function refreshWaitlistOffers() {
  try {
    const entries = await listMyWaitlistEntries();
    renderWaitlistOffers(entries);
  } catch (error) {
    waitlistMessage.textContent = error.message;
  }
}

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
    await refreshWaitlistOffers();
    setInterval(refreshWaitlistOffers, 15000);
  } catch (error) {
    showError(eventError, error.message);
  }
}

loadEvent();
