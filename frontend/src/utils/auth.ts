// Server-side OIDC handler lives in the TanStack Start server route at
// src/routes/api/auth.$.ts. Bearer tokens are read from the redux auth slice
// per request by the http wrapper, so no global header sync is needed here.

// A full page load, since the server has to clear the session cookie and end
// the session at the identity server.
export function logout(): void {
  window.location.assign("/api/auth/logout")
}
