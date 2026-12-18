import { signup, login } from "../api.js";
import { saveSession, isLoggedIn, getUser } from "../session.js";

const loginForm = document.querySelector("#login-form");
const signupForm = document.querySelector("#signup-form");
const signupPassword = document.querySelector("#signup-password");
const confirmPassword = document.querySelector("#signup-confirm-password");
const confirmPasswordError = document.querySelector("#confirm-password-error");

const showLoginButton = document.querySelector("#show-login");
const showSignupButton = document.querySelector("#show-signup");

const loginButton = document.querySelector("#login-button");
const signupButton = document.querySelector("#signup-button");

const loginError = document.querySelector("#login-error");
const signupError = document.querySelector("#signup-error");
const authMessage = document.querySelector("#auth-message");

function authErrorMessage(error) {
  if (error.code === "EMAIL_TAKEN") {
    return "That email address is already registered. Try logging in or use another email.";
  }
  if (error.code === "NETWORK_ERROR") {
    return "Unable to connect. Check your connection and try again.";
  }
  if (error.code === "VALIDATION") {
    return /password/i.test(error.message)
      ? "Password must be between 8 and 1,024 characters."
      : "Please check the information entered and try again.";
  }
  if (error.code === "INVALID_CREDENTIALS") {
    return "Email or password is incorrect.";
  }
  if (error.status >= 500 || error.code === "INTERNAL_SERVER_ERROR") {
    return "We couldn't complete your request right now. Please try again later.";
  }
  return error.message || "We couldn't complete your request. Please try again.";
}

function validatePasswordConfirmation() {
  const mismatch =
    confirmPassword.value.length > 0 &&
    confirmPassword.value !== signupPassword.value;

  confirmPassword.setCustomValidity(mismatch ? "Passwords do not match." : "");
  confirmPasswordError.hidden = !mismatch;
  return !mismatch;
}

for (const toggle of document.querySelectorAll(".password-toggle")) {
  toggle.addEventListener("click", () => {
    const input = document.getElementById(toggle.getAttribute("aria-controls"));
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(reveal));
    toggle.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
  });
}

signupPassword.addEventListener("input", validatePasswordConfirmation);
confirmPassword.addEventListener("input", validatePasswordConfirmation);

function showForm(formName) {
  const showingLogin = formName === "login";

  loginForm.hidden = !showingLogin;
  signupForm.hidden = showingLogin;

  showLoginButton.className = showingLogin
    ? "button button-primary"
    : "button button-secondary";

  showSignupButton.className = showingLogin
    ? "button button-secondary"
    : "button button-primary";

  showLoginButton.setAttribute("aria-selected", String(showingLogin));
  showSignupButton.setAttribute("aria-selected", String(!showingLogin));
  showLoginButton.tabIndex = showingLogin ? 0 : -1;
  showSignupButton.tabIndex = showingLogin ? -1 : 0;

  loginError.hidden = true;
  signupError.hidden = true;
  if (showingLogin) {
    confirmPassword.setCustomValidity("");
    confirmPasswordError.hidden = true;
  } else {
    validatePasswordConfirmation();
  }
  authMessage.textContent = "";
}

function redirectUser(user) {
  if (user.role === "organizer") {
    window.location.href = "./organizer.html";
  } else if (user.role === "staff") {
    window.location.href = "./checkin.html";
  } else {
    window.location.href = "./tickets.html";
  }
}

showLoginButton.addEventListener("click", () => showForm("login"));
showSignupButton.addEventListener("click", () => showForm("signup"));

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  loginError.hidden = true;
  loginButton.disabled = true;
  loginButton.textContent = "Logging in...";

  const formData = new FormData(loginForm);

  try {
    const result = await login(
      formData.get("email").trim(),
      formData.get("password"),
    );

    saveSession(result.token, result.user);
    redirectUser(result.user);
  } catch (error) {
    loginError.textContent = authErrorMessage(error);
    loginError.hidden = false;
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Log in";
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!validatePasswordConfirmation()) {
    confirmPassword.focus();
    return;
  }

  signupError.hidden = true;
  signupButton.disabled = true;
  signupButton.textContent = "Creating account...";

  const formData = new FormData(signupForm);

  try {
    const result = await signup(
      formData.get("name").trim(),
      formData.get("email").trim(),
      formData.get("password"),
      formData.get("role"),
    );

    saveSession(result.token, result.user);
    redirectUser(result.user);
  } catch (error) {
    signupError.textContent = authErrorMessage(error);
    signupError.hidden = false;
  } finally {
    signupButton.disabled = false;
    signupButton.textContent = "Create account";
  }
});

if (isLoggedIn()) {
  const user = getUser();

  if (user) {
    redirectUser(user);
  }
}
