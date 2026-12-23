// Server-only config. Import this from server route handlers exclusively, so
// that none of it ends up in the client bundle (CI greps the bundle for it).

function read(name: string, devDefault: string): string {
  const value = process.env[name]
  if (value) return value
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} must be set in production`)
  }
  return devDefault
}

// Getters, so a missing variable fails the login request that needs it rather
// than the whole server.
export const serverRuntimeConfig = {
  get clientId() {
    return read("CLIENT_ID", "frontend")
  },
  get clientSecret() {
    return read("CLIENT_SECRET", "511536EF-F270-4058-80CA-1C89C192F69A")
  },
  // HMAC key for the auth transaction + session cookies.
  get cookieSecret() {
    return read("COOKIE_SECRET", "dev-cookie-secret-change-me-in-prod")
  },
}
