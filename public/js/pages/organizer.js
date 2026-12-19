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
const errorState = document.querySelector("#organizer-error-state");
const errorText = document.querySelector("#organizer-error-text");
const notice = document.querySelector("#organizer-success");
const emptyState = document.querySelector("#organizer-empty");
const eventsContainer = document.querySelector("#organizer-events");
const eventForm = document.querySelector("#event-form");
const createButton = document.querySelector("#create-event-button");
const logoutButton = document.querySelector("#logout-button");
const createPanel = document.querySelector("#create-event");
const createToggle = document.querySelector("#create-toggle");
const nav = document.querySelector("#siteNav");
const navToggle = document.querySelector("#navToggle");

function showNotice(message, type) {
  notice.textContent = message;
  notice.hidden = false;
  notice.dataset.type = type;
  notice.classList.toggle("is-success", type === "success");
  notice.classList.toggle("is-error", type === "error");
}
function showError(message) {
  showNotice(message, "error");
}
function showSuccess(message) {
  showNotice(message, "success");
}
function setCreatePanel(open) {
  createPanel.hidden = !open;
  createToggle.setAttribute("aria-expanded", String(open));
  if (open) {
    createPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("#event-title").focus({ preventScroll: true });
  }
}
function setEventsView(state, message = "") {
  loading.hidden = state !== "loading";
  errorState.hidden = state !== "error";
  emptyState.hidden = state !== "empty";
  eventsContainer.hidden = state !== "list";
  if (state === "error") errorText.textContent = message;
}
function formatPrice(cents) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(cents / 100);
}
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function createField(labelText, type, name, required = true) {
  const wrapper = document.createElement("div");
  const label = make("label", "", labelText);
  const input = document.createElement("input");
  input.type = type;
  input.name = name;
  input.required = required;
  if (type === "number" && name === "price") { input.min = "0"; input.step = "0.01"; }
  if (type === "number" && name === "capacity") { input.min = "1"; input.step = "1"; }
  label.append(input);
  wrapper.append(label);
  return { wrapper, input };
}
function createEventCard(event, index) {
  const article = make("article", "ticket-card");
  article.dataset.id = event.id;
  const date = new Date(event.startsAt);
  const validDate = !Number.isNaN(date.getTime());
  const dateBlock = make("div", "ticket-card__date");
  dateBlock.append(make("span", "ticket-card__month", validDate ? date.toLocaleString("en-NG", { month: "short" }) : ""));
  dateBlock.append(make("span", "ticket-card__day", validDate ? String(date.getDate()) : "–"));
  dateBlock.append(make("span", "ticket-card__time", validDate ? date.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) : ""));
  const body = make("div", "ticket-card__body");
  const top = make("div", "ticket-card__top");
  const eventInfo = document.createElement("div");
  eventInfo.append(make("h3", "ticket-card__title", event.title));
  eventInfo.append(make("p", "ticket-card__meta", `${event.venue || "Venue not specified"}, ${event.city}`));
  top.append(eventInfo);
  const published = event.status === "published";
  top.append(make("span", `badge ${published ? "badge--published" : "badge--draft"}`, published ? "Published" : "Draft"));
  body.append(top);
  const available = Number(event.availableSeats) || 0;
  const seatLine = make("p", "ticket-card__seats");
  seatLine.append(make("strong", "", available.toLocaleString("en-NG")), document.createTextNode(" seats available"));
  body.append(seatLine);

  const tiers = Array.isArray(event.tiers) ? event.tiers : [];
  if (!tiers.length) body.append(make("p", "tiers__none", "No ticket tiers yet. Add one before you publish."));
  else {
    const tierList = make("ul", "tiers");
    for (const tier of tiers) {
      const item = make("li", "tier");
      item.append(make("span", "tier__name", tier.name));
      item.append(make("span", "tier__price", formatPrice(tier.priceCents)));
      const percent = tier.capacity > 0 ? Math.min(100, Math.round((tier.sold / tier.capacity) * 100)) : 0;
      const bar = document.createElement("progress");
      bar.className = "tier__progress";
      bar.max = tier.capacity;
      bar.value = tier.sold;
      bar.setAttribute("aria-label", `${tier.name}: ${tier.sold} of ${tier.capacity} sold`);
      item.append(bar, make("span", "tier__sold", `${tier.sold} of ${tier.capacity} sold`));
      tierList.append(item);
    }
    body.append(tierList);
  }

  const tierForm = document.createElement("form");
  tierForm.className = "tier-form";
  const tierName = createField("Tier name", "text", "name");
  const tierPrice = createField("Price (NGN)", "number", "price");
  const tierCapacity = createField("Ticket capacity", "number", "capacity");
  const addTierButton = make("button", "btn btn--lav btn--sm", "Add tier");
  addTierButton.type = "submit";
  tierForm.append(tierName.wrapper, tierPrice.wrapper, tierCapacity.wrapper, addTierButton);
  tierForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    addTierButton.disabled = true;
    try {
      const price = Number(tierPrice.input.value);
      const capacity = Number(tierCapacity.input.value);
      if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100))) throw new Error("Enter a valid ticket price.");
      if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("Capacity must be a positive whole number.");
      await addTicketTier(event.id, { name: tierName.input.value.trim(), priceCents: Math.round(price * 100), capacity });
      showSuccess("Ticket tier added successfully.");
      await loadEvents();
    } catch (error) {
      showError(error.message || "Unable to add ticket tier.");
      addTierButton.disabled = false;
    }
  });
  body.append(tierForm);

  const actions = make("div", "ticket-card__actions");
  const actionButton = make("button", `btn btn--sm ${published ? "btn--ghost" : "btn--gold"}`, published ? "Unpublish event" : "Publish event");
  actionButton.type = "button";
  actionButton.disabled = !published && tiers.length === 0;
  actionButton.addEventListener("click", async () => {
    actionButton.disabled = true;
    try {
      if (published) { await unpublishEvent(event.id); showSuccess("Event unpublished successfully."); }
      else { await publishEvent(event.id); showSuccess("Event published successfully."); }
      await loadEvents();
    } catch (error) {
      showError(error.message || "Unable to update event status.");
      actionButton.disabled = false;
    }
  });
  actions.append(actionButton);
  body.append(actions);
  article.append(dateBlock, body);
  return article;
}

async function loadEvents() {
  setEventsView("loading");
  eventsContainer.replaceChildren();
  try {
    const events = await listOrganizerEvents();
    document.querySelector("#stat-total").textContent = events.length;
    document.querySelector("#stat-published").textContent = events.filter((event) => event.status === "published").length;
    document.querySelector("#stat-drafts").textContent = events.filter((event) => event.status === "draft").length;
    document.querySelector("#stat-seats").textContent = events.reduce((sum, event) => sum + (Number(event.availableSeats) || 0), 0).toLocaleString("en-NG");
    if (events.length === 0) { setEventsView("empty"); return; }
    events.forEach((event, index) => eventsContainer.append(createEventCard(event, index)));
    setEventsView("list");
  } catch (error) {
    if (error.status === 401) { clearSession(); window.location.href = "./login.html"; return; }
    setEventsView("error", error.message || "Unable to load your events.");
  }
}

navToggle.addEventListener("click", () => {
  const open = nav.classList.toggle("is-open");
  navToggle.setAttribute("aria-expanded", String(open));
});
createToggle.addEventListener("click", () => setCreatePanel(createPanel.hidden));
document.querySelector("#empty-create").addEventListener("click", () => setCreatePanel(true));
document.querySelector("#create-cancel").addEventListener("click", () => setCreatePanel(false));
document.querySelector("#organizer-retry").addEventListener("click", loadEvents);

eventForm.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  createButton.disabled = true;
  const formData = new FormData(eventForm);
  try {
    const date = new Date(formData.get("startsAt"));
    if (Number.isNaN(date.getTime())) throw new Error("Enter a valid event date.");
    await createEvent({ title: formData.get("title").trim(), city: formData.get("city").trim(), venue: formData.get("venue").trim(), startsAt: date.toISOString() });
    eventForm.reset();
    setCreatePanel(false);
    showSuccess("Event created successfully. Add a ticket tier before publishing.");
    await loadEvents();
  } catch (error) {
    showError(error.message || "Unable to create event.");
  } finally {
    createButton.disabled = false;
  }
});
logoutButton.addEventListener("click", () => { clearSession(); window.location.href = "./login.html"; });

async function initializeDashboard() {
  if (!getToken()) { window.location.href = "./login.html"; return; }
  try {
    const user = await getCurrentUser();
    if (user.role !== "organizer") { window.location.href = "./index.html"; return; }
    document.querySelector("#welcome-name").textContent = user.name || "organizer";
    await loadEvents();
  } catch (error) {
    if (error.status === 401) { clearSession(); window.location.href = "./login.html"; return; }
    setEventsView("error", error.message || "Unable to verify your account.");
  }
}
initializeDashboard();
