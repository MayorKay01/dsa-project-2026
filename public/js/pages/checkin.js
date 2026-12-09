import { checkInTicket, getCurrentUser } from "../api.js";
import { clearSession, getToken } from "../session.js";

const loading = document.querySelector("#checkin-loading");
const errorMessage = document.querySelector("#checkin-error");
const panel = document.querySelector("#checkin-panel");
const form = document.querySelector("#checkin-form");
const checkinButton = document.querySelector("#checkin-button");
const resultMessage = document.querySelector("#checkin-result");
const logoutButton = document.querySelector("#logout-button");

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function formatCheckInTime(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

async function initialize() {
  try {
    const user = await getCurrentUser();

    if (user.role !== "staff") {
      window.location.href = "./index.html";
      return;
    }

    loading.hidden = true;
    panel.hidden = false;
  } catch (error) {
    loading.hidden = true;

    if (error.status === 401) {
      clearSession();
      window.location.href = "./login.html";
      return;
    }

    showError(error.message || "Unable to verify staff access.");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorMessage.hidden = true;
  resultMessage.hidden = true;
  checkinButton.disabled = true;

  const formData = new FormData(form);

  try {
    const result = await checkInTicket(
      formData.get("ticketToken").trim(),
      formData.get("eventId").trim(),
    );

    resultMessage.className = "notice";
    resultMessage.textContent = `Ticket ${result.reference} checked in at ${formatCheckInTime(
      result.checkedInAt,
    )}.`;
    resultMessage.hidden = false;
    form.elements.ticketToken.value = "";
    form.elements.ticketToken.focus();
  } catch (error) {
    if (error.code === "ALREADY_CHECKED_IN" && error.checkedInAt != null) {
      resultMessage.className = "notice";
      resultMessage.textContent = `This ticket was first checked in at ${formatCheckInTime(
        error.checkedInAt,
      )}.`;
      resultMessage.hidden = false;
    } else {
      showError(error.message || "Unable to check in this ticket.");
    }

    if (error.status === 401) {
      clearSession();
      window.location.href = "./login.html";
    }
  } finally {
    checkinButton.disabled = false;
  }
});

logoutButton.addEventListener("click", () => {
  clearSession();
  window.location.href = "./login.html";
});

if (!getToken()) {
  window.location.href = "./login.html";
} else {
  initialize();
}
