import { IStoreUser } from "../types/models"

// Server-side OIDC handler lives in the TanStack Start server route at
// src/routes/api/auth.$.ts. Bearer tokens are read from the redux auth slice
// per request by the http wrapper, so no global header sync is needed here.

interface IMeResponse {
  user: { sub: string; username: string }
  accessToken: string
}

export async function fetchCurrentUser(): Promise<IStoreUser | null> {
  const res = await fetch("/api/auth/me")
  if (res.status === 401) return null
  if (!res.ok) throw new Error(`/api/auth/me failed with status ${res.status}`)

  const { user, accessToken } = (await res.json()) as IMeResponse
  return { id: user.sub, username: user.username, accessToken }
}

// A full page load, since the server has to clear the session cookie and end
// the session at the identity server.
export function logout(): void {
  window.location.assign("/api/auth/logout")
}
