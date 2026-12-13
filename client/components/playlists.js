import { escapeHtml } from "./dom.js";

export function initializePlaylists({ api, session, authModal, showAlert, trackList }) {
  const libraryModalElement = document.querySelector("#library-modal");
  const libraryModal = bootstrap.Modal.getOrCreateInstance(libraryModalElement);
  const content = document.querySelector("#library-content");

  document.querySelector("#save-mix-button").addEventListener("click", async () => {
    if (!session.token) {
      showAlert("Sign in to save your mix.", "error");
      authModal.show();
      return;
    }

    const button = document.querySelector("#save-mix-button");
    button.disabled = true;
    try {
      const title = document.querySelector("#mix-name").value.trim();
      const { data } = await api("/api/playlists", {
        method: "POST",
        body: JSON.stringify({ title, tracks: trackList.getSelected() })
      });
      trackList.clearSelection();
      showAlert(`“${data.playlist.title}” is saved to your library.`, "success");
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      button.disabled = trackList.getSelected().length === 0;
    }
  });

  libraryModalElement.addEventListener("show.bs.modal", loadLibrary);
  content.addEventListener("click", async (event) => {
    const button = event.target.closest(".delete-playlist");
    if (!button) return;

    try {
      await api(`/api/playlists/${encodeURIComponent(button.dataset.playlistId)}`, { method: "DELETE" });
      await loadLibrary();
      showAlert("Mix deleted.", "success");
    } catch (error) {
      showAlert(error.message, "error");
    }
  });

  async function loadLibrary() {
    if (!session.token) {
      content.innerHTML = '<div class="empty-state text-center py-4"><p class="text-secondary">Sign in to see your saved mixes on any device.</p><button class="btn btn-violet" type="button" id="library-sign-in">Sign in</button></div>';
      content.querySelector("#library-sign-in").addEventListener("click", () => {
        libraryModal.hide();
        authModal.show();
      });
      return;
    }

    content.innerHTML = '<div class="loading-label">Loading your mixes…</div>';
    try {
      const { data } = await api("/api/playlists");
      if (!data.playlists.length) {
        content.innerHTML = '<p class="text-secondary mb-0">No mixes yet. Add a few tracks from Find music and save your first mix.</p>';
        return;
      }

      content.innerHTML = data.playlists.map((playlist) => `<section class="playlist-card">
        <div class="d-flex justify-content-between align-items-center gap-3"><div><h3 class="h6 mb-1">${escapeHtml(playlist.title)}</h3><span class="small text-secondary">${playlist.tracks.length} track${playlist.tracks.length === 1 ? "" : "s"}</span></div><button class="btn btn-sm btn-outline-danger delete-playlist" data-playlist-id="${escapeHtml(playlist._id || playlist.id)}" type="button">Delete</button></div>
        ${playlist.tracks.map((track) => `<div class="playlist-track"><div class="min-w-0"><div class="small text-truncate">${escapeHtml(track.title)}</div><div class="small text-secondary text-truncate">${escapeHtml(track.artist)}</div></div>${/^https:\/\//i.test(track.previewUrl || "") ? `<audio controls preload="none" src="${escapeHtml(track.previewUrl)}" aria-label="Preview ${escapeHtml(track.title)}"></audio>` : ""}</div>`).join("")}
      </section>`).join("");
    } catch (error) {
      content.innerHTML = `<p class="text-danger mb-0">${escapeHtml(error.message)}</p>`;
    }
  }
}
