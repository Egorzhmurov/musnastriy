(() => {
  const alertBox = document.querySelector("#app-alert");
  const authAlert = document.querySelector("#auth-alert");
  const authModalElement = document.querySelector("#auth-modal");
  const libraryModalElement = document.querySelector("#library-modal");
  const authModal = bootstrap.Modal.getOrCreateInstance(authModalElement);
  const libraryModal = bootstrap.Modal.getOrCreateInstance(libraryModalElement);
  const selectedTracks = new Map();
  let resultTracks = [];
  let generatedUrl = "";

  const auth = {
    token: localStorage.getItem("vibewave-token") || "",
    user: null
  };

  function showAlert(message, kind = "info") {
    alertBox.textContent = message;
    alertBox.dataset.kind = kind;
    alertBox.hidden = false;
    window.clearTimeout(showAlert.timeout);
    showAlert.timeout = window.setTimeout(() => { alertBox.hidden = true; }, 6500);
  }

  function showAuthAlert(message, kind = "error") {
    authAlert.textContent = message;
    authAlert.dataset.kind = kind;
    authAlert.hidden = false;
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (auth.token) headers.set("Authorization", `Bearer ${auth.token}`);
    const response = await fetch(url, { ...options, headers });
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json") ? await response.json() : null;
    if (!response.ok) {
      if (response.status === 401 && auth.token) {
        setSignedOut();
      }
      throw new Error(data?.detail || data?.error || "The request could not be completed.");
    }
    return { response, data };
  }

  function setSignedIn(result) {
    auth.token = result.token;
    auth.user = result.user;
    localStorage.setItem("vibewave-token", result.token);
    document.querySelector("#account-button").textContent = result.user.name;
  }

  function setSignedOut() {
    auth.token = "";
    auth.user = null;
    localStorage.removeItem("vibewave-token");
    document.querySelector("#account-button").textContent = "Sign in";
  }

  async function restoreSession() {
    if (!auth.token) return;
    try {
      const { data } = await request("/api/me");
      auth.user = data.user;
      document.querySelector("#account-button").textContent = data.user.name;
    } catch {
      setSignedOut();
    }
  }

  function setBusy(button, busy, busyText, idleText) {
    button.disabled = busy;
    button.innerHTML = busy ? `<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>${busyText}` : idleText;
  }

  function renderTracks(tracks) {
    resultTracks = tracks;
    selectedTracks.clear();
    document.querySelector("#mix-count").textContent = "(0)";
    document.querySelector("#save-mix-button").disabled = true;
    const trackList = document.querySelector("#track-list");
    if (!tracks.length) {
      trackList.innerHTML = '<div class="text-secondary small py-3">No playable previews came back for that vibe. Try a more specific description.</div>';
      return;
    }
    trackList.innerHTML = tracks.map((track, index) => {
      const key = `${track.provider}:${track.id}`;
      const artwork = /^https:\/\//i.test(track.artwork || "") ? `<img class="track-art" src="${escapeHtml(track.artwork)}" alt="" loading="lazy">` : '<div class="track-art track-art-fallback" aria-hidden="true">♫</div>';
      const playable = /^https:\/\//i.test(track.previewUrl || "");
      const player = playable
        ? `<audio class="track-audio" controls preload="none" src="${escapeHtml(track.previewUrl)}" aria-label="Preview ${escapeHtml(track.title)}"></audio>`
        : '<span class="small text-secondary">Preview unavailable</span>';
      return `<article class="track-card" data-track-index="${index}" data-track-key="${escapeHtml(key)}">
        ${artwork}
        <div class="track-copy"><h4>${escapeHtml(track.title)}</h4><div class="track-meta">${escapeHtml(track.artist)} · ${escapeHtml(track.provider)}</div></div>
        <div class="track-controls d-flex align-items-center gap-2">${player}<button class="btn btn-sm btn-outline-light add-track-button" type="button">Add to mix</button></div>
      </article>`;
    }).join("");
  }

  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelector("#vibe-prompt").value = button.dataset.prompt;
      document.querySelector("#vibe-prompt").focus();
    });
  });

  document.querySelector("#vibe-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.querySelector("#find-button");
    const results = document.querySelector("#find-results");
    setBusy(button, true, "Finding your sound…", "Find my sound <span aria-hidden=\"true\">→</span>");
    results.hidden = true;
    try {
      const { data } = await request("/api/find_music", {
        method: "POST",
        body: JSON.stringify({ prompt: document.querySelector("#vibe-prompt").value })
      });
      const tags = [...(data.analysis.mood || []), ...(data.analysis.genres || [])];
      document.querySelector("#analysis-card").innerHTML = `<p>${escapeHtml(data.analysis.summary)}</p>${tags.map((tag) => `<span class="vibe-tag">${escapeHtml(tag)}</span>`).join("")}`;
      const notes = [];
      if (data.analysis.fallback) notes.push("AI analysis is unavailable; matching with keywords from your description.");
      if (data.providersUnavailable) notes.push("Music search providers are temporarily unavailable.");
      else if (data.failedSources?.length) notes.push(`Some results may be missing while ${data.failedSources.join(" and ")} are unavailable.`);
      if (data.message) notes.push(data.message);
      document.querySelector("#provider-note").textContent = notes.join(" ");
      renderTracks(data.tracks || []);
      results.hidden = false;
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      setBusy(button, false, "", "Find my sound <span aria-hidden=\"true\">→</span>");
    }
  });

  document.querySelector("#track-list").addEventListener("click", (event) => {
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
    document.querySelector("#mix-count").textContent = `(${selectedTracks.size})`;
    document.querySelector("#save-mix-button").disabled = selectedTracks.size === 0;
  });

  document.querySelector("#save-mix-button").addEventListener("click", async () => {
    if (!auth.token) {
      showAlert("Sign in to save your mix.", "error");
      authModal.show();
      return;
    }
    const button = document.querySelector("#save-mix-button");
    button.disabled = true;
    try {
      const title = document.querySelector("#mix-name").value.trim();
      const { data } = await request("/api/playlists", {
        method: "POST",
        body: JSON.stringify({ title, tracks: [...selectedTracks.values()] })
      });
      selectedTracks.clear();
      document.querySelectorAll(".add-track-button").forEach((item) => {
        item.textContent = "Add to mix";
        item.classList.remove("btn-light");
        item.classList.add("btn-outline-light");
      });
      document.querySelector("#mix-count").textContent = "(0)";
      showAlert(`“${data.playlist.title}” is saved to your library.`, "success");
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      button.disabled = selectedTracks.size === 0;
    }
  });

  document.querySelector("#generate-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.querySelector("#generate-button");
    const result = document.querySelector("#generation-result");
    setBusy(button, true, "Making your track…", "Create my track <span aria-hidden=\"true\">✦</span>");
    result.hidden = true;
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: document.querySelector("#generate-prompt").value.trim(),
          duration: Number(document.querySelector("#duration").value)
        })
      });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error("The generation service returned an invalid response.");
      }
      if (!response.ok || typeof data.audio_data !== "string" || !data.audio_data.startsWith("data:audio/")) {
        let errorMessage = "The audio could not be generated.";
        errorMessage = data.detail || data.error || errorMessage;
        throw new Error(errorMessage);
      }
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
      const audioType = data.audio_data.slice(5, data.audio_data.indexOf(";"));
      const extension = audioType === "audio/mpeg" ? "mp3" : audioType === "audio/flac" ? "flac" : audioType === "audio/wav" || audioType === "audio/wave" ? "wav" : "audio";
      generatedUrl = data.audio_data;
      result.innerHTML = `<div class="d-flex justify-content-between gap-3 align-items-center mb-3"><div><div class="section-kicker">YOUR ORIGINAL TRACK</div><div class="fw-semibold mt-1">${escapeHtml(document.querySelector("#generate-prompt").value.trim())}</div></div><a href="${generatedUrl}" download="vibewave-track.${extension}">Download</a></div><audio controls autoplay src="${generatedUrl}" aria-label="Generated VibeWave track"></audio>`;
      result.hidden = false;
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      setBusy(button, false, "", "Create my track <span aria-hidden=\"true\">✦</span>");
    }
  });

  document.querySelectorAll("[data-auth-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const register = button.dataset.authView === "register";
      authAlert.hidden = true;
      authAlert.textContent = "";
      document.querySelector("#login-form").hidden = register;
      document.querySelector("#register-form").hidden = !register;
      document.querySelector("#auth-title").textContent = register ? "Create your account" : "Welcome back";
      document.querySelectorAll("[data-auth-view]").forEach((item) => item.classList.toggle("active", item === button));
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
      const { data } = await request(url, { method: "POST", body: JSON.stringify(body) });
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

  libraryModalElement.addEventListener("show.bs.modal", loadLibrary);

  async function loadLibrary() {
    const content = document.querySelector("#library-content");
    if (!auth.token) {
      content.innerHTML = '<div class="empty-state text-center py-4"><p class="text-secondary">Sign in to see your saved mixes on any device.</p><button class="btn btn-violet" type="button" id="library-sign-in">Sign in</button></div>';
      content.querySelector("#library-sign-in").addEventListener("click", () => {
        libraryModal.hide();
        authModal.show();
      });
      return;
    }
    content.innerHTML = '<div class="loading-label">Loading your mixes…</div>';
    try {
      const { data } = await request("/api/playlists");
      if (!data.playlists.length) {
        content.innerHTML = '<p class="text-secondary mb-0">No mixes yet. Add a few tracks from Find music and save your first mix.</p>';
        return;
      }
      content.innerHTML = data.playlists.map((playlist) => `<section class="playlist-card">
        <div class="d-flex justify-content-between align-items-center gap-3"><div><h3 class="h6 mb-1">${escapeHtml(playlist.title)}</h3><span class="small text-secondary">${playlist.tracks.length} track${playlist.tracks.length === 1 ? "" : "s"}</span></div><button class="btn btn-sm btn-outline-danger delete-playlist" data-playlist-id="${escapeHtml(playlist._id || playlist.id)}" type="button">Delete</button></div>
        ${playlist.tracks.map((track) => `<div class="playlist-track"><div class="min-w-0"><div class="small text-truncate">${escapeHtml(track.title)}</div><div class="small text-secondary text-truncate">${escapeHtml(track.artist)}</div></div>${/^https:\/\//i.test(track.previewUrl || "") ? `<audio controls preload="none" src="${escapeHtml(track.previewUrl)}" aria-label="Preview ${escapeHtml(track.title)}"></audio>` : ""}</div>`).join("")}
      </section>`).join("");
      content.querySelectorAll(".delete-playlist").forEach((button) => {
        button.addEventListener("click", async () => {
          try {
            await request(`/api/playlists/${encodeURIComponent(button.dataset.playlistId)}`, { method: "DELETE" });
            await loadLibrary();
            showAlert("Mix deleted.", "success");
          } catch (error) {
            showAlert(error.message, "error");
          }
        });
      });
    } catch (error) {
      content.innerHTML = `<p class="text-danger mb-0">${escapeHtml(error.message)}</p>`;
    }
  }

  document.querySelector("#account-button").addEventListener("click", (event) => {
    if (auth.token) {
      event.preventDefault();
      event.stopPropagation();
      const shouldSignOut = window.confirm("Sign out of VibeWave AI?");
      if (shouldSignOut) {
        setSignedOut();
        showAlert("You have been signed out.", "success");
      }
    }
  });

  restoreSession();
})();
