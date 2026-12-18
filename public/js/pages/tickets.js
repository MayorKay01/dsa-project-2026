import { listMyBookings, getCurrentUser } from "../api.js";
import { clearSession, getToken } from "../session.js";
import qrcode from "../qr.js";

const loading = document.querySelector("#tickets-loading");
const errorMessage = document.querySelector("#tickets-error");
const emptyMessage = document.querySelector("#tickets-empty");
const ticketsList = document.querySelector("#tickets-list");
const logoutButton = document.querySelector("#logout-button");

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function formatPrice(amountCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(amountCents / 100);
}

function createTicket(booking) {
  const article = document.createElement("article");
  article.className = "ticket-card";

  const eventTitle = booking.event?.title || "Event unavailable";
  const tierName = booking.tier?.name || "Ticket tier unavailable";

  const heading = document.createElement("h2");
  heading.textContent = eventTitle;
  article.append(heading);

  const status = document.createElement("span");
  status.className = `ticket-status${["paid", "pending"].includes(booking.status) ? ` ticket-status-${booking.status}` : ""}`;
  status.textContent = booking.status;
  status.setAttribute("aria-label", `Booking status: ${booking.status}`);
  article.append(status);

  const detailItems = [
    ["Ticket type", tierName],
    ["Reference", booking.reference],
    ["Quantity", booking.quantity],
    ["Total", formatPrice(booking.totalCents)],
  ];
  const venueParts = [booking.event?.venue, booking.event?.city].filter(Boolean);
  if (venueParts.length) detailItems.splice(1, 0, ["Venue", venueParts.join(", ")]);
  if (booking.event?.startsAt) {
    const date = new Date(booking.event.startsAt);
    if (!Number.isNaN(date.getTime())) {
      detailItems.splice(1, 0, ["Date", new Intl.DateTimeFormat("en-NG", {
        weekday: "short", day: "numeric", month: "short", year: "numeric",
        hour: "numeric", minute: "2-digit",
      }).format(date)]);
    }
  }

  const detailGroup = document.createElement("div");
  detailGroup.className = "ticket-details";
  for (const [label, value] of detailItems) {
    const paragraph = document.createElement("p");
    paragraph.className = "ticket-detail";
    paragraph.textContent = `${label}: ${value ?? "—"}`;
    detailGroup.append(paragraph);
  }
  const statusDetail = document.createElement("p");
  statusDetail.className = "ticket-detail ticket-booking-status";
  statusDetail.textContent = `Status: ${booking.status}`;
  detailGroup.append(statusDetail);
  article.append(detailGroup);

  if (booking.status === "paid") {
    const qrContainer = document.createElement("div");
    qrContainer.className = "ticket-qr";

    if (typeof booking.ticketToken !== "string" || !booking.ticketToken) {
      const message = document.createElement("p");
      message.textContent =
        "Ticket QR code is unavailable. Please refresh or contact support.";
      qrContainer.append(message);
    } else {
      try {
        const qr = qrcode(0, "M");
        qr.addData(booking.ticketToken, "Byte");
        qr.make();

        const image = document.createElement("img");
        image.className = "ticket-qr-image";
        image.src = qr.createDataURL(4);
        image.alt = `Check-in QR code for ${eventTitle}`;
        qrContainer.append(image);
        const hint = document.createElement("p");
        hint.textContent = "Show this code at the event entrance.";
        qrContainer.append(hint);
      } catch (error) {
        console.error("Failed to generate ticket QR code", error);
        const message = document.createElement("p");
        message.textContent =
          "Ticket QR code could not be generated. Please contact support.";
        qrContainer.append(message);
      }
    }

    article.append(qrContainer);
  }

  return article;
}

async function loadTickets() {
  loading.hidden = false;
  errorMessage.hidden = true;
  emptyMessage.hidden = true;
  ticketsList.replaceChildren();

  try {
    const user = await getCurrentUser();

    if (user.role !== "attendee") {
      window.location.href = "./index.html";
      return;
    }

    const bookings = await listMyBookings();

    loading.hidden = true;

    if (bookings.length === 0) {
      emptyMessage.hidden = false;
      return;
    }

    for (const booking of bookings) {
      ticketsList.append(createTicket(booking));
    }
  } catch (error) {
    loading.hidden = true;

    if (error.status === 401) {
      clearSession();
      window.location.href = "./login.html";
      return;
    }

    showError(
      error.message || "Unable to load your tickets. Please try again.",
    );
  }
}

logoutButton.addEventListener("click", () => {
  clearSession();
  window.location.href = "./login.html";
});

if (!getToken()) {
  window.location.href = "./login.html";
} else {
  loadTickets();
}
