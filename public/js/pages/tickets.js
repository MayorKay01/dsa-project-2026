import { listMyBookings, getCurrentUser } from "../api.js";
import { clearSession, getToken } from "../session.js";
import qrcode from "../vendor/qrcode.mjs";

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

  const details = [
    `Event: ${eventTitle}`,
    `Ticket type: ${tierName}`,
    `Reference: ${booking.reference}`,
    `Quantity: ${booking.quantity}`,
    `Total: ${formatPrice(booking.totalCents)}`,
    `Status: ${booking.status}`,
  ];

  const heading = document.createElement("h2");
  heading.textContent = eventTitle;
  article.append(heading);

  for (const detail of details.slice(1)) {
    const paragraph = document.createElement("p");
    paragraph.textContent = detail;
    article.append(paragraph);
  }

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
