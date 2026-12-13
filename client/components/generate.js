import { escapeHtml, setBusy } from "./dom.js";

export function initializeGeneration({ api, showAlert }) {
  document.querySelector("#generate-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.querySelector("#generate-button");
    const result = document.querySelector("#generation-result");
    setBusy(button, true, "Making your track…", 'Create my track <span aria-hidden="true">✦</span>');
    result.hidden = true;

    try {
      const prompt = document.querySelector("#generate-prompt").value.trim();
      const { data } = await api("/api/generate", {
        method: "POST",
        body: JSON.stringify({
          prompt,
          duration: Number(document.querySelector("#duration").value)
        })
      });

      if (typeof data?.audio_data !== "string" || !data.audio_data.startsWith("data:audio/")) {
        throw new Error("The audio could not be generated.");
      }

      const audioType = data.audio_data.slice(5, data.audio_data.indexOf(";"));
      const extension = audioType === "audio/mpeg" ? "mp3"
        : audioType === "audio/flac" ? "flac"
          : audioType === "audio/wav" || audioType === "audio/wave" ? "wav" : "audio";
      const audioUrl = escapeHtml(data.audio_data);
      result.innerHTML = `<div class="d-flex justify-content-between gap-3 align-items-center mb-3"><div><div class="section-kicker">YOUR ORIGINAL TRACK</div><div class="fw-semibold mt-1">${escapeHtml(prompt)}</div></div><a href="${audioUrl}" download="vibewave-track.${extension}">Download</a></div><audio controls autoplay src="${audioUrl}" aria-label="Generated VibeWave track"></audio>`;
      result.hidden = false;
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      setBusy(button, false, "", 'Create my track <span aria-hidden="true">✦</span>');
    }
  });
}
