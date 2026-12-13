import { createApiClient } from "./components/api.js";
import { initializeAuth } from "./components/auth.js";
import { createAlert } from "./components/dom.js";
import { initializeFind } from "./components/find.js";
import { initializeGeneration } from "./components/generate.js";
import { initializePlaylists } from "./components/playlists.js";
import { initializeTrackList } from "./components/tracks.js";

const session = {
  token: localStorage.getItem("vibewave-token") || "",
  user: null
};
const showAlert = createAlert("#app-alert", 6500);
const showAuthAlert = createAlert("#auth-alert");

let handleUnauthorized = () => {};
const api = createApiClient(session, () => handleUnauthorized());
const auth = initializeAuth({ api, session, showAlert, showAuthAlert });
handleUnauthorized = auth.setSignedOut;

const trackList = initializeTrackList();
initializeFind({ api, showAlert, trackList });
initializeGeneration({ api, showAlert });
initializePlaylists({
  api,
  session,
  authModal: auth.modal,
  showAlert,
  trackList
});

auth.restoreSession();
