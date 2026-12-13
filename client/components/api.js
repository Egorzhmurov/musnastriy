export function createApiClient(session, onUnauthorized = () => {}) {
  return async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (session.token) {
      headers.set("Authorization", `Bearer ${session.token}`);
    }

    const response = await fetch(url, { ...options, headers });
    const contentType = response.headers.get("content-type") || "";
    let data = null;
    if (contentType.includes("application/json")) {
      try {
        data = await response.json();
      } catch {
        throw new Error("The server returned an invalid response.");
      }
    }

    if (!response.ok) {
      if (response.status === 401 && session.token) {
        onUnauthorized();
      }
      throw new Error(data?.detail || data?.error || "The request could not be completed.");
    }

    return { response, data };
  };
}
