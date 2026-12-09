import { signup, login } from "../api.js";
import { saveSession, isLoggedIn, getUser } from "../session.js";

const loginForm = document.querySelector("#login-form");
const signupForm = document.querySelector("#signup-form");

const showLoginButton = document.querySelector("#show-login");
const showSignupButton = document.querySelector("#show-signup");

const loginButton = document.querySelector("#login-button");
const signupButton = document.querySelector("#signup-button");

const loginError = document.querySelector("#login-error");
const signupError = document.querySelector("#signup-error");
const authMessage = document.querySelector("#auth-message");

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

  loginError.hidden = true;
  signupError.hidden = true;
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
    loginError.textContent = error.message;
    loginError.hidden = false;
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Log in";
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();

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
    signupError.textContent = error.message;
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
