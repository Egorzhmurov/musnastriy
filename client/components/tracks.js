import { escapeHtml } from "./dom.js";

export function initializeTrackList() {
  const trackList = document.querySelector("#track-list");
  const mixCount = document.querySelector("#mix-count");
  const saveButton = document.querySelector("#save-mix-button");
  const selectedTracks = new Map();
  let resultTracks = [];

  function updateSelection() {
    mixCount.textContent = `(${selectedTracks.size})`;
    saveButton.disabled = selectedTracks.size === 0;
  }

  function render(tracks) {
    resultTracks = tracks;
    selectedTracks.clear();
    updateSelection();

    if (!tracks.length) {
      trackList.innerHTML = '<div class="text-secondary small py-3">No playable previews came back for that vibe. Try a more specific description.</div>';
      return;
    }

    trackList.innerHTML = tracks.map((track, index) => {
      const key = `${track.provider}:${track.id}`;
      const artwork = /^https:\/\//i.test(track.artwork || "")
        ? `<img class="track-art" src="${escapeHtml(track.artwork)}" alt="" loading="lazy">`
        : '<div class="track-art track-art-fallback" aria-hidden="true">♫</div>';
      const playable = /^https:\/\//i.test(track.previewUrl || "");
      const player = playable
        ? `<audio class="track-audio" controls preload="none" src="${escapeHtml(track.previewUrl)}" aria-label="Preview ${escapeHtml(track.title)}"></audio>`
        : '<span class="small text-secondary">Preview unavailable</span>';

      return `<article class="track-card" data-track-index="${index}" data-track-key="${escapeHtml(key)}">
        ${artwork}
        <div class="track-copy"><h4>${escapeHtml(track.title)}</h4><div class="track-meta">${escapeHtml(track.artist)} · ${escapeHtml(track.provider)}</div></div>
        <div class="track-controls">${player}<button class="btn btn-sm btn-outline-light add-track-button" type="button">Add to mix</button></div>
      </article>`;
    }).join("");
  }

  trackList.addEventListener("click", (event) => {
    const button = event.target.closest(".add-track-button");
    if (!button) return;

    const card = button.closest("[data-track-index]");
    const track = resultTracks[Number(card.dataset.trackIndex)];
    const key = `${track.provider}:${track.id}`;
    if (selectedTracks.has(key)) {
      selectedTracks.delete(key);
      button.textContent = "Add to mix";
      button.classList.remove("btn-light");
      button.classList.add("btn-outline-light");
    } else {
      selectedTracks.set(key, track);
      button.textContent = "Added";
      button.classList.remove("btn-outline-light");
      button.classList.add("btn-light");
    }
    updateSelection();
  });

  function clearSelection() {
    selectedTracks.clear();
    trackList.querySelectorAll(".add-track-button").forEach((button) => {
      button.textContent = "Add to mix";
      button.classList.remove("btn-light");
      button.classList.add("btn-outline-light");
    });
    updateSelection();
  }

  return {
    clearSelection,
    getSelected: () => [...selectedTracks.values()],
    render
  };
}
