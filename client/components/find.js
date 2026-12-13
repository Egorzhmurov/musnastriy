import { escapeHtml, setBusy } from "./dom.js";

export function initializeFind({ api, showAlert, trackList }) {
  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      const prompt = document.querySelector("#vibe-prompt");
      prompt.value = button.dataset.prompt;
      prompt.focus();
    });
  });

  document.querySelector("#vibe-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.querySelector("#find-button");
    const results = document.querySelector("#find-results");
    setBusy(button, true, "Finding your sound…", 'Find my sound <span aria-hidden="true">→</span>');
    results.hidden = true;

    try {
      const { data } = await api("/api/find_music", {
        method: "POST",
        body: JSON.stringify({ prompt: document.querySelector("#vibe-prompt").value })
      });
      const analysis = data.analysis || {};
      const tags = [...(analysis.mood || []), ...(analysis.genres || [])];
      document.querySelector("#analysis-card").innerHTML =
        `<p>${escapeHtml(analysis.summary)}</p>${tags.map((tag) => `<span class="vibe-tag">${escapeHtml(tag)}</span>`).join("")}`;

      const notes = [];
      if (analysis.fallback) notes.push("AI analysis is unavailable; matching with keywords from your description.");
      if (data.providersUnavailable) notes.push("Music search providers are temporarily unavailable.");
      else if (data.failedSources?.length) {
        notes.push(`Some results may be missing while ${data.failedSources.join(" and ")} are unavailable.`);
      }
      if (data.message) notes.push(data.message);
      document.querySelector("#provider-note").textContent = notes.join(" ");
      trackList.render(data.tracks || []);
      results.hidden = false;
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      setBusy(button, false, "", 'Find my sound <span aria-hidden="true">→</span>');
    }
  });
}
