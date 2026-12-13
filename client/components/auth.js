import { setBusy } from "./dom.js";

export function initializeAuth({ api, session, showAlert, showAuthAlert }) {
  const authModal = bootstrap.Modal.getOrCreateInstance(document.querySelector("#auth-modal"));
  const authAlert = document.querySelector("#auth-alert");
  const accountButton = document.querySelector("#account-button");

  function setSignedIn(result) {
    session.token = result.token;
    session.user = result.user;
    localStorage.setItem("vibewave-token", result.token);
    accountButton.textContent = result.user.name;
  }

  function setSignedOut() {
    session.token = "";
    session.user = null;
    localStorage.removeItem("vibewave-token");
    accountButton.textContent = "Sign in";
  }

  async function restoreSession() {
    if (!session.token) return;
    try {
      const { data } = await api("/api/me");
      session.user = data.user;
      accountButton.textContent = data.user.name;
    } catch {
      setSignedOut();
    }
  }

  document.querySelectorAll("[data-auth-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const register = button.dataset.authView === "register";
      authAlert.hidden = true;
      authAlert.textContent = "";
      document.querySelector("#login-form").hidden = register;
      document.querySelector("#register-form").hidden = !register;
      document.querySelector("#auth-title").textContent = register ? "Create your account" : "Welcome back";
      document.querySelectorAll("[data-auth-view]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
    });
  });

  document.querySelector("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitAuth("/api/auth/login", {
      email: document.querySelector("#login-email").value,
      password: document.querySelector("#login-password").value
    }, event.currentTarget);
  });

  document.querySelector("#register-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitAuth("/api/auth/register", {
      name: document.querySelector("#register-name").value,
      email: document.querySelector("#register-email").value,
      password: document.querySelector("#register-password").value
    }, event.currentTarget);
  });

  async function submitAuth(url, body, form) {
    const button = form.querySelector('button[type="submit"]');
    const idleText = button.innerHTML;
    authAlert.hidden = true;
    setBusy(button, true, url === "/api/auth/login" ? "Signing in…" : "Creating account…", idleText);

    try {
      const { data } = await api(url, { method: "POST", body: JSON.stringify(body) });
      setSignedIn(data);
      authModal.hide();
      showAlert(`You're signed in, ${data.user.name}.`, "success");
    } catch (error) {
      const message = url === "/api/auth/login" && error.message === "Email or password is incorrect."
        ? `${error.message} If this is your first time, choose Create account.`
        : error.message;
      showAuthAlert(message);
    } finally {
      setBusy(button, false, "", idleText);
    }
  }

  accountButton.addEventListener("click", (event) => {
    if (!session.token) return;
    event.preventDefault();
    event.stopPropagation();
    if (window.confirm("Sign out of VibeWave AI?")) {
      setSignedOut();
      showAlert("You have been signed out.", "success");
    }
  });

  return { modal: authModal, restoreSession, setSignedOut };
}
