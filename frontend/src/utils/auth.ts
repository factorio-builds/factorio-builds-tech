import { IStoreUser } from "../types/models"

// Server-side OIDC handler lives in the TanStack Start server route at
// src/routes/api/auth.$.ts. Bearer tokens are read from the redux auth slice
// per request by the http wrapper, so no global header sync is needed here.

interface IMeResponse {
  user: { sub: string; username: string }
  accessToken: string
}

const tokenOwners = new Map<string, string>()

export async function fetchCurrentUser(): Promise<IStoreUser | null> {
  const res = await fetch("/api/auth/me")
  if (res.status === 401) return null
  if (!res.ok) throw new Error(`/api/auth/me failed with status ${res.status}`)

  const { user, accessToken } = (await res.json()) as IMeResponse
  tokenOwners.set(accessToken, user.sub)
  return { id: user.sub, username: user.username, accessToken }
}

/**
 * The token of the current session, if it's a newer one of the same user. A page
 * can be open for longer than its token is valid, and the user may have logged
 * in again in another tab, possibly as somebody else.
 */
export async function fetchNewerToken(
  accessToken: string
): Promise<string | undefined> {
  const user = await fetchCurrentUser().catch(() => null)
  if (!user || user.accessToken === accessToken) return undefined
  return tokenOwners.get(accessToken) === user.id ? user.accessToken : undefined
}

// A full page load, since the server has to clear the session cookie and end
// the session at the identity server.
export function logout(): void {
  window.location.assign("/api/auth/logout")
}
