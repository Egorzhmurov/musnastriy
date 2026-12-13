export function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

export function createAlert(selector, timeout = 0) {
  const element = document.querySelector(selector);
  let timer;

  return (message, kind = "info") => {
    element.textContent = message;
    element.dataset.kind = kind;
    element.hidden = false;
    window.clearTimeout(timer);
    if (timeout) {
      timer = window.setTimeout(() => {
        element.hidden = true;
      }, timeout);
    }
  };
}

export function setBusy(button, busy, busyText, idleText) {
  button.disabled = busy;
  button.innerHTML = busy
    ? `<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>${busyText}`
    : idleText;
}
